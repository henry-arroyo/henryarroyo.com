# henryarroyo.com

Henry Arroyo's personal site: a map of connected subjects, seen through six lenses.

## Built With

- [Astro](https://astro.build) 6, static output
- TypeScript, plain CSS with custom properties, no UI framework
- [three.js](https://threejs.org), downloaded only when someone opens the 3D view
- Node 22's built-in test runner, plus Playwright and axe for browser tests

## Run it

Needs Node 22.18 or newer.

```bash
npm install
npm run dev        # http://localhost:4321
npm run edit       # the same site, with the editor at http://localhost:4330/edit/
npm run build      # validate content, type-check, build, then inspect dist/
npm run preview    # serve the production build
npm test           # graph, game and search logic
npm run test:e2e   # browser tests against dist/ (build first)
```

The browser tests need Chromium once: `npx playwright install --with-deps chromium`.

## Where things are

| Path | What it holds |
|---|---|
| `src/content/nodes/*.md` | Every item on the map, one file each |
| `src/content/edges.json` | Connections, with the reason for each |
| `src/content/challenges.json` | Six Degrees crossings |
| `src/content/copy.json` | Text that belongs to a page: About, the front pages, list introductions |
| `editor/` | The content editor: form, rules, history, upgrades and the live service |
| `hosting/` | The AWS template, build steps and CloudFront function |
| `src/lib/` | Schema, graph, game and search logic with no DOM |
| `src/scripts/` | Browser code: map, lenses, preferences, sky, 3D |
| `src/components/lenses/` | The front page for each lens |
| `scripts/` | Content validation, build inspection, star catalogue packing |

## Edit the content

On the live site, go to https://henryarroyo.com/edit/ and sign in.

- **Save** stores a change right away. Visitors don't see it yet.
- **Publish** makes everything saved public. It takes a minute or two.
- **Earlier versions** are at the bottom of each form. The last three are kept beside the current one, for every item and page. Bringing one back keeps what it replaces. It also keeps the item's status and any connection made since, so nothing is left stranded.

A change that would break the site is refused with the reason, and nothing is written. There is no delete: set an item to Draft or Private to take it off the site. "I've approved this" is a checklist and is never published. Game crossings, button labels and other small interface text are still part of the code.

`npm run edit` opens the same editor on this computer, at http://localhost:4330/edit/. It changes the files in `src/content/`. **The live site has its own content**, so once that exists, local edits never reach it. Use it to write before the first release, or to try things.

## Add a recording

Upload it to SoundCloud, then choose New, Recording in the editor and paste the track's address. SoundCloud's player loads only when someone presses play.

## Change the structure

The live content outlives any release, so each release fits it to the new code before building:

- New fields, pages and items take their starting text from `src/content/`.
- If a change leaves existing text without a place, **the release stops and names it**. Add an entry to `editor/upgrades.ts` that moves the text, or retires it to an archive kept with the content. Entries also run over earlier versions, so those can still be brought back.
- If anything fails, the live site and its content stay as they were.

`npm run release -- --check` tries your code against the live content without changing anything.

## Add a node by hand

Copy an existing file in `src/content/nodes/`. The file name must match `id`.

```yaml
---
id: my-idea
kind: idea            # domain, idea, experience, essay, question, project, experiment, recording
title: "My idea"
label: "Short name"   # optional, for the map
summary: "One real sentence. It appears on the map and in search."
domains: [technology]
lenses: [explorer, engineer]
status: draft         # published, draft or private
map: { x: 500, y: 350, z: 0.1, side: right }   # x 0–1000, y 0–700, z -1 to 1
provenance: "Where the facts came from. Never published."
---
```

Questions also need `view` and `objection`. Only `published` nodes leave the build. Drafts still live in the repository, so keep anything truly private out of it.

## Add a connection by hand

Add an object to `edges.json`. Published nodes need at least one.

```json
{ "id": "my-link", "from": "my-idea", "to": "technology", "label": "Short name", "relation": "analogy", "explanation": "Why these two belong together, in a sentence or two.", "playable": true, "reading": "my-idea" }
```

`relation` is what kind of claim it is: `evidence`, `perspective`, `analogy`, `question` or `speculation`. It sets the line style and the wording.

## Add a challenge

Add `{ "id", "from", "to", "moves" }` to `challenges.json`. Breadth-first search checks that it can be solved within `moves` and takes at least two. Unfair ones are skipped with a warning.

## Release

Commit, then:

```bash
npm run release
```

That sends the last commit to AWS CodeBuild, which combines it with the live content, runs every check and publishes. Only changes to the site itself need this. `npm run content:pull` copies the live content into `src/content/` if you want it here or in git.

Once this is set up, **don't upload `dist/` by hand**. It holds the content from this repository, not the live content.

## AWS

The editor's services were created on December 14, 2026 as the stack `henryarroyo-site` in us-west-2, from `hosting/stack.yaml`. They work with the bucket and CloudFront distribution that already served the site, so the certificate and DNS stay as they are. Content has its own private bucket because everything in the site's bucket can be read through CloudFront.

`.env` holds `AWS_PROFILE`, `AWS_REGION`, `CONTENT_BUCKET` and `BUILD_PROJECT`. Git ignores it. Sign in before a release:

```bash
aws login --profile henryarroyo-site
```

After changing the template:

```bash
aws cloudformation deploy --profile henryarroyo-site --stack-name henryarroyo-site --template-file hosting/stack.yaml --capabilities CAPABILITY_IAM
```

**Still to do at launch, in this order:**

1. Invite yourself. Cognito emails a temporary password, and the first sign-in sets up an authenticator app. `PEOPLE_POOL` is in the stack's outputs.
   ```bash
   aws cognito-idp admin-create-user --profile henryarroyo-site --user-pool-id PEOPLE_POOL --username YOU@EXAMPLE.COM --user-attributes Name=email,Value=YOU@EXAMPLE.COM Name=email_verified,Value=true
   ```
2. Attach the CloudFront function `henryarroyo-site-rewrite` to the distribution's default behavior, as a viewer request function. The current site keeps working with it.
3. Run `npm run release`. This replaces the public site, and the live content starts from `src/content/`.
4. Change the distribution's custom error responses for 403 and 404 to `/404.html` with status 404.

## Credits

Star positions come from [d3-celestial](https://github.com/ofrohn/d3-celestial) by Olaf Frohn (BSD-3-Clause), derived from the XHIP catalogue. Rebuild `public/sky.bin` with `npm run sky -- path/to/stars.6.json`.
