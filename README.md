<div align="center">
    <img src="assets/logo.png" alt="LeetHub-Neo">
</div>

<p align="center">
  <a href="https://github.com/legojeon/LeetHub-Neo/blob/main/LICENSE">
    <img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="license"/>
  </a>
  <a href="https://chromewebstore.google.com/detail/leethub-neo/egbdcojidgchchkfmglgcahhmlncfcbj?hl=ko">
    <img src="https://img.shields.io/chrome-web-store/v/egbdcojidgchchkfmglgcahhmlncfcbj.svg" alt="chrome web store version"/>
  </a>
  <a href="https://chromewebstore.google.com/detail/leethub-neo/egbdcojidgchchkfmglgcahhmlncfcbj?hl=ko">
    <img src="https://img.shields.io/chrome-web-store/d/egbdcojidgchchkfmglgcahhmlncfcbj.svg" alt="chrome web store users"/>
  </a>
</p>

<p align="center">
  <strong>English</strong> | <a href="README.ko.md">한국어</a>
</p>

## What is LeetHub-Neo?

LeetHub-Neo is a Chrome extension for keeping your LeetCode practice organized in
GitHub. It syncs accepted submissions automatically, gives you a side panel while
you solve problems, and helps turn solved problems into a searchable study space
with notes, topic indexes, templates, repository folder settings, optional README
automation, and translated problem statements.

LeetHub-Neo supports both [LeetCode.com](https://leetcode.com/) and
[LeetCode.cn](https://leetcode.cn/).

LeetHub-Neo is a fork of
[LeetHub-3.0](https://github.com/raphaelheinz/LeetHub-3.0), with additional
features and maintenance for this project.

## What's New in 1.3.2

- **GitHub sign-in** now returns to repository setup in the authorization tab
  or reuses an open setup tab. A fixed callback avoids redirects to GitHub Feed.
- **Repository recovery** pauses sync if the connected repository disappears or
  access changes. You can check again or choose a new destination while keeping
  your GitHub sign-in.
- **Safer switching** keeps the previous settings until GitHub confirms the
  replacement. A new repository or sync folder gets a fresh sync history.
  Local Scratchpad notes, sketches, and personal preferences stay in place.
- Repeated clicks share one sync request. Opening the setup page no longer
  starts another import.

## Installation

Install LeetHub-Neo from the Chrome Web Store:

<p>
  <a href="https://chromewebstore.google.com/detail/leethub-neo/egbdcojidgchchkfmglgcahhmlncfcbj?hl=ko">
    <img src="https://user-images.githubusercontent.com/53124886/111952712-34f12300-8aee-11eb-9fdd-ad579a1eb235.png" alt="Available in the Chrome Web Store">
  </a>
</p>

You can also install it manually as an unpacked extension from this repository.

### Manual Installation

1. Clone this repository or download `LeetHub-Neo-v1.3.2.zip` from
   [Releases](https://github.com/legojeon/LeetHub-Neo/releases) and extract it.
2. Open `chrome://extensions` and enable **Developer mode**.
3. Click **Load unpacked** and select the folder containing `manifest.json`.

No build step is required. To update an unpacked installation, replace the
files in the same folder, click **Reload**, and refresh any open LeetCode tabs.

## How to Use

1. Install LeetHub-Neo and open the extension or side panel.
2. Click **Authenticate** and authorize LeetHub-Neo on GitHub.
3. Select an existing repository or enter a name for a new private repository.
4. Choose a sync folder and language preferences, then confirm the connection.
5. If you enable initial sync, LeetHub-Neo imports your accepted submissions.
   If no LeetCode tab is open, the import waits until you open LeetCode.
   Sign in to LeetCode and follow the progress in the **LeetHub** tab.
6. Open a LeetCode problem and solve it normally. After an accepted submission,
   wait for LeetHub-Neo to finish syncing before changing the editor or leaving
   the page.
7. Use **Sync Previous** in LeetHub settings if you want to import accepted
   submissions that were solved before installing or configuring LeetHub-Neo.
8. Use the side panel tabs while solving problems.
   - **Problem**: view the problem statement, optional translation, diagrams,
     and translation review request button.
   - **Scratchpad**: write problem-specific solve notes and add optional sketch
     tabs for data structures or diagrams. Double-click a tab to rename it.
     Drafts save locally, while accepted submissions sync text as `memo.txt` and
     drawings as `sketch.svg`, `sketch-2.svg`, and so on.
   - **Topics**: browse topic notes, related solved problems, and reusable
     templates.
   - **LeetHub**: review progress, sync previous submissions, and change
     repository settings.

### Reconnecting a Repository

If sync pauses, open the **LeetHub** tab and follow the message for your repository.

| What happened | What to do |
| --- | --- |
| Repository unavailable | Choose **Check again** after restoring access, or connect another repository. LeetHub-Neo only creates a repository when you ask it to. |
| Repository moved or recreated under the same name | Select it again to confirm the destination. LeetHub-Neo checks the GitHub repository ID. |
| Write access denied | Check your write permissions and whether the repository is archived. |
| GitHub rate limit or network error | Wait or restore your connection, then choose **Check again**. |
| GitHub sign-in expired | Choose **Authenticate**. Your repository settings are saved. |

After reconnecting, use **Sync Previous** to import any submissions you missed.

### Sync Folder

Use the sync folder setting when you want LeetHub-Neo to write inside a dedicated
repository path instead of the repository root. For example, setting the folder
to `LeetCode` keeps generated files under `LeetCode/`.

Example layout:

```text
LeetCode/
  README.md
  Easy/
    0001-two-sum/
      README.md
      two-sum.py
      memo.txt
      sketch.svg
      sketch-2.svg
  Medium/
    0002-add-two-numbers/
      README.md
      add-two-numbers.py
      memo.txt
      Solution.md
  Topics/
    array/
      README.md
      problems.json
      templates.json
      templates/
        python/
          prefix_sum.py
```

The exact problem folder structure depends on your difficulty folder, language
folder, timestamp, and solution post settings.

### README Sync Off

If **Auto update root README** is off, LeetHub-Neo will keep syncing accepted
solutions, scratchpad notes, topic files, and problem metadata, but it will not
rewrite the generated root `README.md` summary. Use this when you maintain a
custom repository README by hand.

### Translation Language

Open LeetHub settings and expand **Translation Language** to choose the language
used by the Problem tab. LeetHub-Neo supports 39 selectable target languages.
Translation first requests the LeetTranslate API for a stored translation, then
falls back to Chrome's built-in Translator API if the server is unavailable or
does not have the translation yet.

If a translated statement feels awkward, click **Request translation review** in
the Problem tab. The request is sent to the LeetTranslate review queue so the
translation can be inspected later.

<p align="center">
  <img src="assets/extension/translate_kr.png" alt="Translated problem in the LeetHub-Neo Problem tab" width="640">
  <br>
  <sub>Translated problem description in the Problem tab</sub>
</p>

## Screenshots

The side panel brings the main study workflow into the LeetCode problem page:
translated descriptions, scratchpad notes and sketches, topic notes, reusable
templates, and progress statistics.

<table>
  <tr>
    <td align="center">
      <img src="assets/extension/home.png" alt="LeetHub-Neo side panel dashboard" width="420">
      <br>
      <sub>Dashboard and recent progress</sub>
    </td>
    <td align="center">
      <img src="assets/extension/translate_kr.png" alt="Translated problem in the LeetHub-Neo Problem tab" width="420">
      <br>
      <sub>Problem description and translation</sub>
    </td>
  </tr>
  <tr>
    <td align="center">
      <img src="assets/extension/scratchpad.png" alt="LeetHub-Neo scratchpad notes and sketches" width="420">
      <br>
      <sub>Scratchpad notes and sketches</sub>
    </td>
    <td align="center">
      <img src="assets/extension/notes.png" alt="LeetHub-Neo user notes" width="420">
      <br>
      <sub>Topic notes and related problems</sub>
    </td>
  </tr>
  <tr>
    <td align="center" colspan="2">
      <img src="assets/extension/topics.png" alt="LeetHub-Neo reusable topic templates" width="420">
      <br>
      <sub>Reusable templates by topic and language</sub>
    </td>
  </tr>
</table>

## Features

- **Automatic GitHub sync**: push accepted LeetCode submissions to your selected
  GitHub repository.
- **Sync folder setting**: choose a repository folder such as `LeetCode/` or
  `algorithm/leetcode/` and keep LeetHub-Neo files inside that path.
- **README sync control**: turn off automatic root `README.md` updates if you
  want LeetHub-Neo to sync solutions without rewriting the repository summary.
- **LeetCode side panel**: open LeetHub-Neo beside the problem page without
  leaving your current solve flow.
- **Problem description translation**: translate English problem descriptions
  into 39 selectable languages with a LeetTranslate server lookup first and
  Chrome's built-in Translator API as fallback.
- **Translation review request**: if a translated statement feels awkward, use
  **Request translation review** in the Problem tab to send a review request.
- **Scratchpad**: keep problem-specific solve notes and optional, renameable
  vector sketch tabs with collapse, resize, pan, and zoom controls. Drafts save
  locally and sync as `memo.txt`, `sketch.svg`, `sketch-2.svg`, and so on inside
  each problem folder.
- **Topic workspace**: browse a problem's topic tags, create topic notes, and
  keep related solved problems grouped under `Topics/`.
- **Reusable templates**: match bundled algorithm and data-structure templates
  to LeetCode topics, then keep new or customized templates in GitHub without
  overwriting user changes.
- **Previous submission sync**: import accepted submissions that were solved
  before installing or configuring LeetHub-Neo.
- **Repository organization options**: choose difficulty folders, language
  folders, timestamped filenames, custom commit messages, and automatic
  `Solution.md` uploads for published solution posts.
- **Progress dashboard**: review solved counts, difficulty distribution, solved
  study days, recent activity, streaks, graphs, and top tags from the LeetHub
  panel.

## Translation Requirements

Problem translation sends LeetCode problem description HTML to
`https://leettranslate.coco.io.kr/` so the server can return a stored
translation when one exists. If that server is unavailable or does not have a
stored translation yet, LeetHub-Neo falls back to Chrome's built-in Translator
API when supported by the user's browser.

Chrome fallback availability depends on your Chrome version, profile, language
pair, and local model availability. If both server translation and Chrome
fallback are unavailable, LeetHub-Neo reports the limitation in the side panel
while the rest of the extension remains usable.

## Repository Layout

LeetHub-Neo can keep the original LeetHub-style problem folders, or organize
submissions with optional sync folder, difficulty folders, and language folders.

Topic features create a study-oriented structure like this:

```text
Topics/
  array/
    README.md
    problems.json
    templates.json
    templates/              # Created when you add or customize a template
      python/
        my_prefix_sum.py
```

Bundled defaults stay read-only inside the extension. `templates.json` stores
only user-owned templates (including customized copies of defaults), so catalog
updates cannot overwrite repository edits.

The generated root `README.md` can summarize solved problems by topic unless
README sync is turned off.

## Future Ideas

- [ ] **Notion and Obsidian workflows**: topic notes already live as Markdown
      files. Future work may expand this into smoother Notion and Obsidian
      workflows, such as automatic hooks, actions, or repository-to-knowledge
      base automation.
- [x] **Scratchpad whiteboard**: problem-specific notes now include optional,
      renameable SVG sketch tabs for data structures, diagrams, and explanation
      drawings.
- [ ] **Big-O notation helper**: a complexity helper could estimate or display
      time and space complexity while developing a solution.

## Project Direction: AI and Platforms

LeetHub-Neo is focused on LeetCode. LeetCode already has a large problem set,
high-quality editorial and community material, and a strong user base, so there
are no current plans to expand LeetHub-Neo to other coding platforms.

The project is also intentionally cautious about adding an AI chatbot directly
into the solving flow. Algorithm practice is valuable because it builds logic,
patience, and independent problem-solving skill. A built-in chatbot can easily
become a shortcut that weakens that learning loop. When AI help is useful, the
recommended workflow is to first struggle with the problem yourself, then use
tools such as ChatGPT, Gemini, or another AI assistant after you are stuck or
after you have solved the problem and want a review.

## Supported LeetCode UI

LeetHub-Neo is designed for LeetCode's old layout and the newer dynamic layout.
The non-dynamic layout may still have issues because LeetCode changes its page
structure frequently.

## Development

```bash
npm run               # Show available commands
npm run setup         # Install dependencies
npm run format        # Auto-format JavaScript, HTML/CSS
npm run format-test   # Check formatting
npm run lint          # Lint and fix JavaScript
npm run lint-test     # Check lint rules
npm run test:unit     # Run unit tests
```

## Optional GitHub OAuth Setup

The unpacked extension can be loaded without creating a new OAuth app. If you
are preparing your own fork or replacing the GitHub OAuth app used by the
extension, create an OAuth app at
[github.com/settings/applications/new](https://github.com/settings/applications/new).

Use these values:

- **Application name**: any name you want, such as `LeetHub-Neo Local`
- **Homepage URL**: `https://github.com/legojeon/LeetHub-Neo`
- **Authorization callback URL**: `https://github.com/legojeon/LeetHub-Neo`

If an existing app requires an exact match and only allows the GitHub home URL,
add the callback above. This fixed path avoids losing the authorization code
when the dashboard redirects to Feed.

For a custom app, update the OAuth constants in the following files.

- `src/js/authorize.js`
- `src/js/oauth2.js`

Do not commit real client secrets from a personal OAuth app.

## Acknowledgements

LeetHub-Neo builds on the work of
[LeetHub-3.0](https://github.com/raphaelheinz/LeetHub-3.0) and the broader
LeetHub project family.

The topic template catalog is adapted from
[leetcode-cheatsheet](https://github.com/jwl-7/leetcode-cheatsheet). Defaults
remain bundled and are copied into a user's GitHub repository only when the
user customizes them.

Syntax highlighting in the Topics panel uses a local
[PrismJS](https://github.com/PrismJS/prism) v2 bundle, limited to the languages
used by the bundled template catalog. See `src/vendor/prism-v2/README.md` and
`src/vendor/prism-v2/LICENSE` for details.

See `THIRD_PARTY_NOTICES.md` for bundled third-party license notices.

## Contribution

Issues and pull requests are welcome. If you want to request a feature, open an
issue with the `feature` label or start a discussion with the use case you want
LeetHub-Neo to support.
