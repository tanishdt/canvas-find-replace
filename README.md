# Canvas Find & Replace

[![Version](https://img.shields.io/badge/version-1.0.0-7353cb)](https://github.com/tanishdt/canvas-find-replace/releases/latest) [![Obsidian](https://img.shields.io/badge/Obsidian-Canvas-7c3aed)](https://obsidian.md/)

Native-feeling Find and Replace for Obsidian Canvas. Quickly locate and edit repeated text across your entire open Canvas without opening card after card. Replacements are checked against the active Canvas snapshot to preserve card positions, connections, and other document fields.

**Version:** 1.0.0  
**Author:** Tanish Vijay · [tanish.digital](https://tanish.digital)

## Screenshots

The actual plugin panel rendered in a disposable, synthetic Canvas browser test. These are not screenshots from a native Obsidian vault.

### Desktop (1024px)

![Canvas Find & Replace desktop synthetic fixture](https://github.com/tanishdt/canvas-find-replace/releases/download/v1.0.0/canvas-find-replace-demo-1024.png)

### Narrow viewport (360px)

![Canvas Find & Replace narrow viewport synthetic fixture](https://github.com/tanishdt/canvas-find-replace/releases/download/v1.0.0/canvas-find-replace-demo-360.png)

## Installation

Requires Obsidian 1.7.2 or later. [Latest release: v1.0.0](https://github.com/tanishdt/canvas-find-replace/releases/tag/v1.0.0).

### With BRAT

Install and enable [BRAT](https://github.com/TfTHacker/obsidian42-brat), run **BRAT: Add a beta plugin for testing**, and paste `https://github.com/tanishdt/canvas-find-replace`. Enable **Canvas Find & Replace** under Community plugins. If BRAT cannot install the release on your device, use the manual installation below; native Obsidian/BRAT installation has not been verified.

### Install manually

1. Download the [latest release ZIP](https://github.com/tanishdt/canvas-find-replace/releases/latest). Extract it into your vault's `.obsidian/plugins/` directory. It contains the folder `canvas-find-replace` with `manifest.json`, `main.js` and `styles.css`.
2. In Obsidian, open Settings → Community plugins and enable **Canvas Find & Replace**. Refresh/restart Obsidian if the plugin is not listed.
3. Test on an expendable Canvas first. The plugin does not automatically edit any notes or canvases when installed.

## How it works

The search traverses text cards in top-to-bottom, left-to-right order and reports individual occurrences, not just the number of cards. The active result is shown in a highlighted context snippet; navigation zooms to the corresponding Canvas card.

| Shortcut | Action |
| --- | --- |
| Ctrl+F / Cmd+F | Open Find |
| Ctrl+H / Cmd+H (where forwarded) | Open Find & Replace |
| Enter | Go to the first/next match |
| Shift+Enter | Go to previous match |
| Enter in replacement field | Replace one |
| Escape | Close the panel |

## Use

- Open a Canvas. **Ctrl+F** (Cmd+F on macOS) opens Find. **Ctrl+H** (Cmd+H where the app forwards the shortcut) opens Find & Replace.
- Enter a literal phrase. The counter gives the selected match, total matches and number of matching text cards. Use the arrows, Enter, or Shift+Enter to navigate; click the highlighted preview to jump to the exact card.
- Match case is optional. Search includes Markdown source inside text cards, including formulas and links, but not attached notes, images, web/file nodes, group titles or edge labels.
- In Replace mode, the lower preview shows the replacement in context. **Replace** changes one match. **Replace all** previews the number of affected cards/occurrences and requires a separate confirmation click. An empty replacement deletes the matched text.
- **Undo replace** reverses the most recent plugin replacement for that open Canvas, but refuses to overwrite subsequent edits to those cards.
- Escape closes the panel. Regular Markdown notes retain their existing shortcuts.
- The command palette offers **Find text in active Canvas** and **Find and replace text in active Canvas** for mobile or conflicting system shortcuts.

## Safety and compatibility

This plugin reads the active live Canvas and uses the native text-card mutation and save methods. It never scans the vault, accesses attached files, sends data over a network, or writes a .canvas file directly. Before any write it validates the preview and current card contents; after the mutation it verifies that all unrelated Canvas document fields (including coordinates, dimensions, edges and custom metadata) match the original, then requests Obsidian to save. If a mutation fails, it attempts and verifies rollback. The native save is scheduled by Obsidian, not a synchronous on-disk transaction. Undo is one level and scoped to the live Canvas session; it is not a backup. Keep backups of important notes.

The live Canvas methods are undocumented Obsidian internals and feature-checked. If unavailable, replacement is refused rather than falling back to direct file writes. No actual personal vault or native Obsidian runtime was accessed during development.

## Troubleshooting

- **Shortcut did not open the panel:** Make sure the active leaf is a Canvas file, not a regular Markdown note. Try the Find or Replace command in the command palette if a system shortcut conflicts.
- **Replace is refused:** Finish editing the card and try again. If cards or matches changed since your preview, review the refreshed results and click Replace again. Read-only canvases are not editable.
- **Undo is refused:** The affected card's text no longer matches the plugin's last replacement; undo refuses to overwrite those subsequent edits. Keep your regular vault backup.
- **Find does not locate text in a linked Markdown note:** By design, attached files are excluded. Open that Markdown note to use its native Find and Replace.
- **Canvas integration unavailable:** Obsidian's live Canvas methods are not public API; a version that changes them may disable the replacement feature. Test the release on a disposable canvas first.

## Verification

19 automated tests pass: matching, case, literal punctuation and Unicode, one/all replacement, exact card and edge preservation, undo, no-match, conflicts, read-only/editing guard, failed mutation and rollback, and keyboard/confirmation behavior in a synthetic Canvas/DOM fixture. Native Obsidian desktop/mobile rendering and save synchronization require acceptance testing on a disposable vault. The Chromium harness also passed at 1024px and 360px using the released plugin code: shortcut entry, navigation, case toggle, one/all replacement, confirmation, undo, conflict checks, literal-safe previews, and viewport bounds. Native Obsidian rendering and save synchronization still require disposable-vault acceptance testing.

## Credit and attribution

Copyright © 2026 Tanish Vijay · [tanish.digital](https://tanish.digital).

If you reuse this project's implementation or screenshots, please credit Tanish Vijay, link to tanish.digital, and link back to this repository. No separate license grant is made by this notice.
