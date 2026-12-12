# Rules for agents working on Sonata

Read `README.md` first: it says what Sonata does, how the code is laid out and how it runs.

## Before changing anything

- Read every file you change to its end, and the README section it touches.
- State the person's request in their own words. Change only what it asks for; propose anything else as a question.
- Where a request can be read two ways, take the narrower reading and ask.
- Leave the decision with the person: recommend, never decide for them.

## What must always hold

- Never write the API key anywhere: no storage, cookie, URL, page markup, log or file. Send it only to the endpoint the person entered.
- Keep Sonata a static site with no build step and no server of its own.
- Word everything on screen as a finished product would: say what is shown and what can be done.
- Never print, copy or commit a secret, including keys used for testing.

## Making a change

- Send every change through a pull request. Never push to `main`.
- Prove a fix: reproduce the failure without it, then show it passes with it.
- Run the page in a browser and exercise the changed path end to end before opening the pull request.
- Report what you verified, what you did not, and what failed, plainly.
