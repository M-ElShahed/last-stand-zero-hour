#!/usr/bin/env python3
"""Capture an Endless run in a real Chrome and take pictures of the game.

This is the script the visual checks are made with. It exists in the repo because a screenshot that
cannot be regenerated from the repository is a picture, not evidence: the numbers and the captures
have to come from the same place, and rebuilding this by hand costs an hour each time.

Run it against a dev server (``npm run dev`` serves on 5188):

    python3 scripts/cdp-endless-capture.py
    python3 scripts/cdp-endless-capture.py --url http://127.0.0.1:5188/ --heroes marcus,elena
    python3 scripts/cdp-endless-capture.py --tiers high --out-dir /tmp/shots --keep-profiles

What it does per hero and per graphics tier:

1. Starts a headless Chrome on its own port with a throwaway profile, so two tiers can run in
   parallel without sharing storage.
2. Seeds the guest profile before the first load: gold, every hero and weapon at level 10, magazine
   and tactical at tier 3, the chosen hero, and the graphics tier. Seeding before the load matters -
   the game merges the stored profile over its defaults, so writing after it starts does nothing.
3. Enters Endless (the dense mode), watches the last ``.skill-btn`` - the first one is the grenade -
   and fires the ultimate the moment it is enabled, then screenshots.
4. Records every floating damage number it sees with its computed colour, and any runtime exception.

It is stdlib only: no pip install, no node, no selenium. The WebSocket handshake with the DevTools
protocol is done by hand in ``CDPClient`` below, which is why the file is longer than the job looks.

Exit code is 1 if any run produced no ultimate or any tier reported a runtime exception, so it can be
used as a gate rather than read by eye.
"""
import argparse
import base64
import json
import os
import platform
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.request

DEFAULT_URL = "http://127.0.0.1:5188/"
DEFAULT_HEROES = ("marcus", "elena", "tarek", "sara", "nour")
DEFAULT_TIERS = ("high", "low")
DEFAULT_PORTS = {"high": 9242, "low": 9243, "medium": 9244}
VIEWPORT = {"width": 390, "height": 844, "deviceScaleFactor": 2, "mobile": True}


def find_chrome(explicit=None):
    """Where Chrome lives, without hardcoding anybody's home directory."""
    if explicit:
        return explicit
    env = os.environ.get("CHROME_PATH")
    if env:
        return env
    candidates = []
    if platform.system() == "Windows":
        for base in (os.environ.get("PROGRAMFILES", ""), os.environ.get("PROGRAMFILES(X86)", ""),
                     os.environ.get("LOCALAPPDATA", "")):
            if base:
                candidates.append(os.path.join(base, "Google", "Chrome", "Application", "chrome.exe"))
    elif platform.system() == "Darwin":
        candidates.append("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    else:
        candidates.extend(["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable",
                           "/usr/bin/chromium", "/usr/bin/chromium-browser"])
    for path in candidates:
        if path and os.path.exists(path):
            return path
    for name in ("google-chrome", "chrome", "chromium", "chromium-browser"):
        found = shutil.which(name)
        if found:
            return found
    raise SystemExit("Chrome not found: pass --chrome or set CHROME_PATH")


class CDPClient:
    def __init__(self, ws_url: str):
        # ws://127.0.0.1:9229/devtools/page/...
        rest = ws_url.replace("ws://", "")
        host_port, path = rest.split("/", 1)
        host, port = host_port.split(":")
        self.sock = socket.create_connection((host, int(port)), timeout=15)
        key = base64.b64encode(os.urandom(16)).decode()
        req = (
            f"GET /{path} HTTP/1.1\r\n"
            f"Host: {host_port}\r\n"
            f"Upgrade: websocket\r\n"
            f"Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            f"Sec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(req.encode())
        buf = b""
        while b"\r\n\r\n" not in buf:
            buf += self.sock.recv(4096)
        self.extra = buf.split(b"\r\n\r\n", 1)[1]
        self.msg_id = 0
        self.events = []

    def _recv_exact(self, n: int) -> bytes:
        chunks = []
        if self.extra:
            take = self.extra[:n]
            chunks.append(take)
            self.extra = self.extra[n:]
            n -= len(take)
        while n > 0:
            chunk = self.sock.recv(n)
            if not chunk:
                raise EOFError("WebSocket closed")
            chunks.append(chunk)
            n -= len(chunk)
        return b"".join(chunks)

    def _recv_frame(self):
        while True:
            b1, b2 = self._recv_exact(2)
            fin = (b1 & 0x80) != 0
            opcode = b1 & 0x0F
            masked = (b2 & 0x80) != 0
            length = b2 & 0x7F
            if length == 126:
                length = struct.unpack("!H", self._recv_exact(2))[0]
            elif length == 127:
                length = struct.unpack("!Q", self._recv_exact(8))[0]
            mask = self._recv_exact(4) if masked else b""
            payload = self._recv_exact(length)
            if masked:
                payload = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
            if opcode == 0x8:
                raise EOFError("Close frame")
            if opcode == 0x9:
                # pong
                continue
            if fin:
                return payload.decode("utf-8", errors="replace")
            # fragmented
            full = [payload]
            while True:
                nb1, nb2 = self._recv_exact(2)
                nfin = (nb1 & 0x80) != 0
                nlen = nb2 & 0x7F
                if nlen == 126:
                    nlen = struct.unpack("!H", self._recv_exact(2))[0]
                elif nlen == 127:
                    nlen = struct.unpack("!Q", self._recv_exact(8))[0]
                full.append(self._recv_exact(nlen))
                if nfin:
                    return b"".join(full).decode("utf-8", errors="replace")

    def _send_text(self, text: str):
        data = text.encode("utf-8")
        mask = os.urandom(4)
        hdr = bytearray([0x81])
        n = len(data)
        if n < 126:
            hdr.append(0x80 | n)
        elif n < 65536:
            hdr.append(0x80 | 126)
            hdr.extend(struct.pack("!H", n))
        else:
            hdr.append(0x80 | 127)
            hdr.extend(struct.pack("!Q", n))
        hdr.extend(mask)
        masked_data = bytes(b ^ mask[i % 4] for i, b in enumerate(data))
        self.sock.sendall(bytes(hdr) + masked_data)

    def call(self, method: str, params=None):
        self.msg_id += 1
        mid = self.msg_id
        self._send_text(json.dumps({"id": mid, "method": method, "params": params or {}}))
        while True:
            msg = json.loads(self._recv_frame())
            if msg.get("id") == mid:
                if "error" in msg:
                    raise RuntimeError(f"CDP error {method}: {msg['error']}")
                return msg.get("result", {})
            self.events.append(msg)

    def eval(self, expr: str):
        res = self.call("Runtime.evaluate", {"expression": expr, "awaitPromise": True, "returnByValue": True})
        if "exceptionDetails" in res:
            raise RuntimeError(f"JS exception: {json.dumps(res['exceptionDetails'])}")
        return res.get("result", {}).get("value")

    def screenshot(self, out_path: str):
        res = self.call("Page.captureScreenshot", {"format": "png"})
        with open(out_path, "wb") as f:
            f.write(base64.b64decode(res["data"]))


def setup_run(cdp, base_url, hero_id, gfx_tier):
    cdp.call("Emulation.setDeviceMetricsOverride", VIEWPORT)
    cdp.call("Page.navigate", {"url": base_url})
    time.sleep(2.2)
    cdp.eval("localStorage.setItem('ls-lang', 'en'); localStorage.setItem('ls-graphics-tier', "
             + json.dumps(gfx_tier) + ");")
    # Seeded before the reload: the game merges the stored profile over its defaults on boot, so a
    # write after it has started is thrown away.
    cdp.eval(f"""(() => {{
        const raw = localStorage.getItem('last_stand_guest_profile_v1');
        const p = raw ? JSON.parse(raw) : {{}};
        p.gold = 5000;
        p.selectedHeroId = {json.dumps(hero_id)};
        p.unlockedHeroes = ['marcus', 'elena', 'tarek', 'sara', 'nour'];
        p.heroLevels = {{ marcus: 10, elena: 10, tarek: 10, sara: 10, nour: 10 }};
        p.selectedWeaponId = 'ar_m4';
        p.weaponLevels = {{ ar_m4: 10, smg_mp5: 10, sg_m870: 10, sr_m24: 10 }};
        p.attachmentLevels = {{ magazine: 3, tactical: 3 }};
        localStorage.setItem('last_stand_guest_profile_v1', JSON.stringify(p));
    }})()""")
    cdp.call("Page.reload")
    time.sleep(1.5)
    for _ in range(25):
        if cdp.eval("""(() => {
            const b = [...document.querySelectorAll('button')].find(x => /play now/i.test(x.textContent || ''));
            if (b) { b.click(); return true; }
            return false;
        })()"""):
            break
        time.sleep(0.5)
    time.sleep(2.5)
    for _ in range(15):
        if cdp.eval("""(() => {
            if (document.querySelector('.skill-btn')) return true;
            const b = [...document.querySelectorAll('button')].find(x => /Endless|لا نهائي/i.test(x.textContent || ''));
            if (b && !b.disabled) b.click();
            return false;
        })()"""):
            break
        time.sleep(1.0)
    time.sleep(2.0)


def collect_floating_samples(cdp):
    """Every damage number on screen, with the colour the style table gave it."""
    return cdp.eval("""(() => {
        const els = [...document.querySelectorAll('.floating-text, [class*="float"]:not(.floating-text-layer)')];
        return els.map(e => ({
            text: (e.textContent || '').trim(),
            color: getComputedStyle(e).color,
            visible: getComputedStyle(e).opacity !== '0'
        })).filter(x => x.text);
    })()""")


def run_hero_combat(cdp, out_dir, base_url, hero_id, gfx_tier, seconds):
    setup_run(cdp, base_url, hero_id, gfx_tier)
    numbers = []
    cast = False
    state = None
    started = time.time()
    step = 0
    while time.time() - started < seconds:
        step += 1
        for sample in collect_floating_samples(cdp) or []:
            if sample not in numbers:
                numbers.append(sample)
        # Screenshots freeze rAF on a software renderer, so none is taken until the cast is ready.
        state = cdp.eval("""(() => {
            const btns = [...document.querySelectorAll('.skill-btn')];
            const btn = btns[btns.length - 1];
            return { ready: !!(btn && !btn.disabled), hud: btn ? (btn.textContent || '').trim() : null };
        })()""")
        if state and state.get("ready"):
            cdp.eval("const btns = [...document.querySelectorAll('.skill-btn')]; btns[btns.length - 1]?.click();")
            time.sleep(0.16)
            cdp.screenshot(os.path.join(out_dir, f"ult_{hero_id}_{gfx_tier}.png"))
            if hero_id == "nour":
                # The thermobaric wave lands after the cast, not on the frame of it.
                time.sleep(0.55)
                cdp.screenshot(os.path.join(out_dir, f"ult_{hero_id}_{gfx_tier}_wave.png"))
            cast = True
            break
        if step % 8 == 0:
            cdp.eval("document.querySelectorAll('.action-btn')[0]?.click();")
        time.sleep(0.5)
    elapsed = time.time() - started
    print(f"RUN {hero_id} {gfx_tier}: ultimate={cast} last={state} elapsed={elapsed:.1f}s", flush=True)
    return {"hero": hero_id, "tier": gfx_tier, "cast": cast, "elapsed": round(elapsed, 1), "numbers": numbers}


def run_tier_worker(args, chrome, gfx_tier, results):
    profile = os.path.join(args.out_dir, f"profile_{gfx_tier}")
    shutil.rmtree(profile, ignore_errors=True)
    port = DEFAULT_PORTS.get(gfx_tier, 9245)
    proc = subprocess.Popen(
        [chrome, "--headless=new", f"--remote-debugging-port={port}", f"--user-data-dir={profile}",
         "--window-size=390,844", "--no-first-run", "--no-default-browser-check",
         "--enable-webgl", "--ignore-gpu-blocklist", "about:blank"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    try:
        ws_url = None
        for _ in range(30):
            try:
                pages = json.loads(urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=2).read())
                page = next((p for p in pages if p.get("type") == "page"), None)
                if page:
                    ws_url = page["webSocketDebuggerUrl"]
                    break
            except Exception:
                time.sleep(0.3)
        if not ws_url:
            raise RuntimeError(f"Chrome DevTools did not come up on port {port}")
        cdp = CDPClient(ws_url)
        cdp.call("Page.enable")
        cdp.call("Runtime.enable")
        runs = [run_hero_combat(cdp, args.out_dir, args.url, hero, gfx_tier, args.seconds)
                for hero in args.heroes]
        errors = [ev.get("params", {}).get("exceptionDetails", {}).get("text")
                  for ev in cdp.events if ev.get("method") == "Runtime.exceptionThrown"]
        results[gfx_tier] = {"runs": runs, "errors": errors}
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except Exception:
            proc.kill()
        if not args.keep_profiles:
            shutil.rmtree(profile, ignore_errors=True)


def collect_failures(tiers, heroes, results):
    """Everything that makes this run a failure, walked over the tiers we asked for.

    The loop is over `tiers`, not over `results`: a worker that dies before it writes its entry
    leaves no key, and iterating the results dict would then report a missing tier as a clean run.
    A harness that under-reports is worse than one that crashes - it hands back a green tick nobody
    earned - so a tier with no entry, no runs, or fewer runs than heroes asked for is a failure.
    """
    failures = []
    for tier in tiers:
        data = results.get(tier)
        if data is None:
            failures.append(f"{tier}: no result recorded - the worker did not finish")
            continue
        if data.get("errors"):
            failures.append(f"{tier}: runtime exceptions {data['errors']}")
        runs = data.get("runs", [])
        if not runs:
            failures.append(f"{tier}: no runs recorded")
        if len(runs) < len(heroes):
            failures.append(f"{tier}: {len(runs)} of {len(heroes)} heroes ran")
        for run in runs:
            if not run["cast"]:
                failures.append(f"{run['hero']} {tier}: never reached an ultimate in {run['elapsed']}s")
    return failures


def self_check():
    """The collector, against the shapes that used to pass silently. Run with --self-check."""
    heroes = ("marcus", "nour")
    clean = {
        "high": {"errors": [], "runs": [{"hero": "marcus", "cast": True, "elapsed": 25.0},
                                        {"hero": "nour", "cast": True, "elapsed": 27.0}]},
        "low": {"errors": [], "runs": [{"hero": "marcus", "cast": True, "elapsed": 30.0},
                                       {"hero": "nour", "cast": True, "elapsed": 31.0}]},
    }
    cases = [
        ("a clean run passes", ("high", "low"), clean, 0),
        ("a tier that never wrote its entry fails",
         ("high", "low", "medium"), clean, 1),
        ("a tier that lost a worker midway fails",
         ("high", "low"), {"high": clean["high"],
                           "low": {"errors": [], "runs": [{"hero": "marcus", "cast": True, "elapsed": 30.0}]}}, 1),
        ("an empty tier fails",
         ("high",), {"high": {"errors": [], "runs": []}}, 1),
        ("a hero that never cast fails",
         ("high",), {"high": {"errors": [], "runs": [{"hero": "marcus", "cast": True, "elapsed": 25.0},
                                                     {"hero": "nour", "cast": False, "elapsed": 65.0}]}}, 1),
        ("a runtime exception fails",
         ("high",), {"high": {"errors": ["boom"], "runs": [{"hero": "marcus", "cast": True, "elapsed": 25.0},
                                                          {"hero": "nour", "cast": True, "elapsed": 27.0}]}}, 1),
    ]
    bad = 0
    for name, case_tiers, case_results, want in cases:
        got = 1 if collect_failures(case_tiers, heroes, case_results) else 0
        mark = "ok" if got == want else "WRONG"
        if got != want:
            bad += 1
        print(f"  {mark:5} {name} (exit {got}, wanted {want})")
    print("self-check:", "passed" if bad == 0 else f"{bad} wrong")
    return 0 if bad == 0 else 1


def main(argv=None):
    parser = argparse.ArgumentParser(description="Capture Endless runs and ultimate casts over CDP.")
    parser.add_argument("--url", default=DEFAULT_URL, help=f"dev server to drive (default {DEFAULT_URL})")
    parser.add_argument("--heroes", default=",".join(DEFAULT_HEROES), help="comma separated hero ids")
    parser.add_argument("--tiers", default=",".join(DEFAULT_TIERS), help="comma separated graphics tiers")
    parser.add_argument("--out-dir", default=os.path.join(tempfile.gettempdir(), "ls-captures"),
                        help="where the screenshots go")
    parser.add_argument("--chrome", default=None, help="path to Chrome (or set CHROME_PATH)")
    parser.add_argument("--seconds", type=float, default=65.0, help="how long to wait for an ultimate")
    parser.add_argument("--keep-profiles", action="store_true", help="leave the throwaway Chrome profiles")
    parser.add_argument("--report", default=None, help="write a JSON report of the runs here")
    parser.add_argument("--self-check", action="store_true",
                        help="check the failure collector against the shapes that used to pass silently")
    args = parser.parse_args(argv)

    if args.self_check:
        return self_check()

    args.heroes = tuple(h.strip() for h in args.heroes.split(",") if h.strip())
    tiers = tuple(t.strip() for t in args.tiers.split(",") if t.strip())
    chrome = find_chrome(args.chrome)
    os.makedirs(args.out_dir, exist_ok=True)

    results = {}
    threads = [threading.Thread(target=run_tier_worker, args=(args, chrome, tier, results)) for tier in tiers]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    print("Runtime exceptions:", {t: results.get(t, {}).get("errors") for t in tiers})
    if args.report:
        with open(args.report, "w", encoding="utf-8") as handle:
            json.dump(results, handle, ensure_ascii=False, indent=2)
        print("report:", args.report)

    failures = collect_failures(tiers, args.heroes, results)
    if failures:
        print("FAILED:", *failures, sep="\n  ")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
