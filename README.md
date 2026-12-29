# One Tree

Joplin plugin that does one thing: shows notebooks and notes in a single tree instead of two columns.

> Desktop only. Requires Joplin 3.0 or newer.

![One Tree in dark and light themes, with and without notebook colors](docs/screenshot-themes.png)

**No extra features piled on top.** The panel keeps the familiar actions of the standard Joplin sidebar, so you work the same way as before, just in one column. The only visual addition is optional notebook colors.

## Features

- **One tree:** notebooks and their notes together, expanded state is remembered.
- **Familiar actions:** create, rename, delete, drag and drop, collapse or expand all.
- **Context menus:** move to notebook, edit, duplicate, export, copy links and other stock actions.
- **Tags, Trash, Conflicts and Sync:** where you expect them. Conflicts appear only when there are any.
- **All notes and counters:** a header button lists every note, and notebooks and tags show note counts.
- **Colors:** right click a notebook; sub-notebooks inherit the color, and it syncs between devices.

![Notebook menu with color swatches](docs/screenshot-menu.png)

## Language

The plugin has no settings of its own. It follows the language selected in Joplin's global settings: English (default), Français, Deutsch, Español, Italiano, Português, Українська, Русский.

## Install

- **Joplin Plugin Directory:** open Tools → Options → Plugins, search for "One Tree", install and restart. See also the [plugin page](https://joplinapp.org/plugins/plugin/com.agteamdev.onetree/).
- **From file:** download `joplin-plugin-onetree-<version>.jpl` from the [releases page](https://github.com/agteamdev/joplin-plugin-onetree/releases), then in Joplin open Tools → Options → Plugins → gear icon → Install from file, and restart.
- **From source:** run the build and install `dist/com.agteamdev.onetree.jpl` the same way.

```bash
./build.sh
```

Drag the panel to the left with View → Change application layout. Hide the standard columns with View → "One Tree: show/hide standard sidebar and note list".

## Support

[Donate](https://nowpayments.io/donation/al3xg0r)

## License

[MIT](LICENSE)
