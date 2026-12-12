# Sonata

You describe what should happen, in whatever words you have, and the page writes short instrumental music that fits: a walk to the stage, a turn at exactly 0:22, an ending at 0:40. The music is worked on as written notes, which you can play in the browser, change by talking to an AI model, and hand to a musician as a MIDI file with a note in words.

It is a static web page with no build step and no server of its own. Each person brings their own API key for an AI model provider.

## What it does

- **Composes from a story.** Describe a scene, a feeling or an exact instruction, optionally with moments that must land at fixed clock times. The page fits the speed so each moment falls on the first beat of its section.
- **Changes what you point at.** Drag across the music to aim at part of it, then say what should happen there. Only what you aimed at can change. Every change can be compared with the state before it, and undone.
- **Talks it through first.** "Talk it through first" asks the model for advice and leaves the music as it is.
- **Reads and writes MIDI.** Type 0 and type 1 files come in exactly. The handover pack is a `.zip` holding a MIDI file, with one named track per part, speed changes, time signatures and a marker at each moment, and a note for the musician. The MIDI file has been tested to play on the Windows General MIDI synthesizer and on a Yamaha DGX keyboard over USB MIDI.
- **Keeps your work in this browser.** Pieces, their history and your library are saved in the browser's `localStorage`.

## Using it

1. Open **Model connection** at the top, paste an API key and choose a model (see below).
2. Choose **New piece**. Describe the story, with any moments that must land at fixed times, or bring in a MIDI file you already have. Bringing in a file sends nothing to the model and keeps every note exactly.
3. Say what should happen, for example "An epic minor version of this tune". Sonata answers with what it understood and what it did, lists each change, gives its own view of where the result falls short, and runs checks of the written notes.
4. Listen with **Before** and **After**, then keep the change or **Go back to before**. Drag across the music to aim the next request at one stretch or part. **Talk it through first** gets advice without changing anything.
5. Choose **Hand over** to save the MIDI file and a note for a musician.

## Connecting a model

Open **Model connection** at the top of the page.

| Field | What to enter |
|---|---|
| Provider | **Anthropic Messages API**, or **OpenAI-compatible** for OpenAI, OpenRouter and other providers that offer `/chat/completions` |
| Endpoint | Leave empty for the provider's default (`https://api.anthropic.com` or `https://api.openai.com/v1`). For OpenRouter, `https://openrouter.ai/api/v1`. For Claude in Amazon Bedrock, an Anthropic Messages endpoint such as `https://bedrock-mantle.us-east-1.api.aws/anthropic` |
| API key | Your key for that endpoint |
| Model | Used for every request: composing, changes and talking it through. The list suggests models; you can type any model ID |

The list marks Claude Opus, GPT Sol and Nemotron Ultra as recommended for composing, and Claude Sonnet, GPT Terra and Nemotron Super as recommended for simpler editing.

The endpoint must accept requests from a web page (CORS). The Anthropic API and OpenRouter do; some providers and gateways do not, and the page then reports that the endpoint could not be reached.

### Where the API key goes

The key is held in the page's memory for as long as the tab is open. It is never written to `localStorage`, `sessionStorage`, cookies, the URL or the page's markup, and it is sent only to the endpoint you entered. Reloading or closing the tab forgets it; **Clear key** forgets it at once. Each request is billed to that key.

Everything else you type, including your stories and the music, goes to the same endpoint as part of each request, because the model keeps no memory between requests.

## Running it locally

Any static file server works. From the repository root:

```sh
python3 -m http.server 8787
```

Then open <http://localhost:8787/>.

## Deploying to Cloudflare Pages

Connect the repository in Cloudflare Pages with no build command and the repository root as the output directory. Or deploy from your machine with Wrangler:

```sh
npx wrangler pages deploy . --project-name sonata
```

Any other static host (GitHub Pages, Netlify, an S3 bucket) serves it the same way.

## How the code is laid out

```
index.html          the page's markup
css/styles.css      all styles, light and dark
js/core.js          the written-notes model: pieces, timing, edits, checks, MIDI read and write (no DOM)
js/ai.js            the prompts sent to the model and the reading of its replies (no DOM)
js/material.js      the built-in example piece, library clips and starter stories
js/synth.js         sketch playback with the Web Audio API
js/store.js         saving pieces and the library in the browser
js/connection.js    the model connection: Anthropic and OpenAI-compatible streaming, file downloads
js/app.js           the interface
docs/               the product spec Sonata is built from (PDF)
```

The scripts are plain browser scripts, loaded in that order with `defer`. `core.js` and `ai.js` also load in Node:

```sh
node -e "const Core = require('./js/core.js'); console.log(Object.keys(Core).length)"
```

## License

The code is licensed under the [GNU Affero General Public License](LICENSE), version 3 or (at your option) any later version.

## Credit

Built from ["Tell Your Story With Music: Customer Stories and Product Spec"](docs/Tell-Your-Story-With-Music-Customer-Stories-and-Product-Spec.pdf) by Christoforus Yoga Haryanto, licensed under [Creative Commons Attribution-ShareAlike 4.0 International](https://creativecommons.org/licenses/by-sa/4.0/). A few of the starter requests adapt that spec's customer quotes. The example piece, the library clips and the sketch sounds were written for this page.
