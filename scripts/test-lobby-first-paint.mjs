import test from 'node:test';
import assert from 'node:assert/strict';
import { readSource } from './lib-repo-source.mjs';

const screen = await readSource('src/games/last-stand/LastStandGame.tsx');

/** The engine-creation effect: the block that builds the engine and enters the lobby. */
function mountEffect(source) {
  const at = source.indexOf('engineRef.current = engine;');
  assert.ok(at > 0, 'the mount effect has to assign the engine');
  const start = source.lastIndexOf('useEffect(', at);
  const end = source.indexOf('}, []);', at);
  return source.slice(start, end);
}

test('the first street is applied in the same synchronous block as the first lobby', () => {
  const effect = mountEffect(screen);
  assert.match(effect, /engine\.enterLobby\(\);/, 'the lobby is entered here');
  assert.match(
    effect,
    /engine\.setLobbyStage\(initialStageRef\.current\);/,
    'and the stage is applied here, in the same tick - not in a timer'
  );
  // Order matters: the lobby has to exist before the street is set on it, and both before the return.
  assert.ok(
    effect.indexOf('engine.enterLobby();') < effect.indexOf('engine.setLobbyStage(initialStageRef.current);'),
    'the street is set after the lobby exists'
  );
  const callAt = effect.indexOf('engine.setLobbyStage(initialStageRef.current);');
  assert.doesNotMatch(
    effect.slice(Math.max(0, callAt - 120), callAt),
    /setTimeout/,
    'wrapping this call in a timer is the bug: the opening frame would stay on the default city'
  );
});

test('the stage the first paint uses is the one the screen opened with', () => {
  assert.match(screen, /const initialStageRef = useRef\(selectedStage\);/, 'captured once, from the opening state');
  assert.match(
    screen,
    /const \[selectedStage, setSelectedStage\] = useState\(\(\) => Math\.min\(15, profile\.highestStage \|\| 1\)\)/,
    'and that is the player\'s own stage, not stage 1'
  );
});

test('changes after the first paint are still debounced, so a swipe does not build every city', () => {
  const debounced = screen.slice(screen.indexOf('const timer = window.setTimeout'));
  assert.match(debounced.slice(0, 200), /setLobbyStage\(selectedStage\), 220\)/, 'the swipe protection survives');
});

test('the engine default is still Cairo, so the fix has to be the screen applying the stage early', async () => {
  const engine = await readSource('src/game/GameEngine.ts');
  assert.match(engine, /private lobbyCity: CityId = 'cairo';/, 'the default is the night city that leaked');
  assert.match(engine, /public setLobbyStage\(stage: number\): void \{/, 'and setLobbyStage is the way out of it');
});
