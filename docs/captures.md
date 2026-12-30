# Capture rules

## An `-ar` file name is not evidence of Arabic

Until #94 the header carried a globe button that switched the language. #94 moved the language into
Settings -> Language and removed the globe, so a capture script that still clicks the globe now
captures **English** and saves it under an `-ar` name, with no error to notice (`langClicked: none`).

A screenshot in the wrong language under a right-looking name is worse than a wrong number, because
nobody questions a file name.

So any capture whose name says `-ar` must:

1. set the language through Settings -> العربية (or the `ls-lang` key plus a reload), and
2. verify Arabic text is present in the DOM - or read it off the pixels - **before** saving.

Captures taken before #94, while the globe still existed, are genuine Arabic.

## A picture is evidence only when it comes from the game

A projection computed from geometry, a diagram or a mock is a shape reference. It has to be
labelled as one wherever it is shown, and it cannot settle a question about how the game looks.
The render wins.
