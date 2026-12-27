# One Tree

Joplin plugin that shows notebooks and notes in a single tree, with notebook colors. Desktop only.

## Features

- **One column:** notebooks and notes together, expanded state is remembered.
- **Colors:** right click a notebook; sub-notebooks inherit the color, and it syncs between devices.
- **Sync:** start or cancel synchronisation from the bottom of the panel.
- **Manage:** rename, delete, drag and drop, collapse or expand all.
- **Tags:** browse notes by tag, edit tags, drag a note onto a tag.
- **Trash:** restore items, delete notes permanently, empty the trash.
- **Create:** new note and new notebook from the right click menu.
- **Languages:** English, Russian, Ukrainian, picked from Joplin settings.

## Install

Build the plugin:

```bash
./build.sh
```

In Joplin open Options → Plugins → gear icon → Install from file, pick `dist/com.agteamdev.onetree.jpl` and restart.

Drag the panel to the left with View → Change application layout. Hide the standard columns with View → "One Tree: show/hide standard sidebar and note list".

## License

[MIT](LICENSE)
