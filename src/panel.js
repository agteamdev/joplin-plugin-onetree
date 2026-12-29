/* global webviewApi */
(() => {
	const COLORS = ['#e53935', '#fb8c00', '#fdd835', '#00b96b', '#00acc1', '#1e88e5', '#6a00f4', '#d81b60'];
	let state = null;
	let editing = false;
	let drag = null;
	const TRASH = 'trash';
	let trashOpen = false;
	let conflictsOpen = false;
	let showAll = false;

	const el = (tag, className, text) => {
		const node = document.createElement(tag);
		if (className) node.className = className;
		if (text) node.textContent = text;
		return node;
	};
	const PATHS = {
		note: 'M4 2h5l3 3v9H4z M9 2v3h3',
		todo: 'M3 3h10v10H3z',
		done: 'M3 3h10v10H3z M5.5 8l2 2 3.5-4',
		all: 'M5 2h8v9H5z M3 5v9h8',
		conflict: 'M8 2l6.5 12h-13z M8 6v4 M8 12h.01',
		folder: 'M2 4h4l1.5 2H14v7H2z',
		tag: 'M2 2h6l6 6-6 6-6-6z M5 5h.01',
		trash: 'M3 4h10 M6 4V2h4v2 M4.5 4l.5 10h6l.5-10',
	};
	// Monochrome line icons that follow the theme text color
	const icon = name => {
		const node = el('span', 'ot-icon');
		node.innerHTML = `<svg viewBox="0 0 16 16"><path d="${PATHS[name]}"/></svg>`;
		return node;
	};
	const byTitle = (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true });
	const closeMenu = () => document.querySelectorAll('.ot-menu').forEach(m => m.remove());

	function row(depth, color, data) {
		const node = el('div', 'ot-row');
		Object.assign(node.dataset, data);
		node.style.paddingLeft = `${8 + depth * 14}px`;
		node.style.borderLeftColor = color || 'transparent';
		return node;
	}

	// open: true or false for a row with children, null for an empty one
	const arrow = open => el('span', open === null ? 'ot-arrow' : `ot-arrow ${open ? 'ot-open' : 'ot-closed'}`);

	const count = n => (n ? el('span', 'ot-count', String(n)) : '');
	const noteKind = n => (n.is_todo ? (n.todo_completed ? 'done' : 'todo') : 'note');
	const noteRow = (n, depth, color, data) => {
		const node = row(depth, color, { note: n.id, ...data });
		if (n.id === state.selected) node.classList.add('ot-selected');
		node.append(el('span', 'ot-arrow'), icon(noteKind(n)), el('span', 'ot-title', n.title || state.t.untitled));
		return node;
	};
	// Notes of a notebook together with all its sub-notebooks
	const countNotes = id => state.notes.filter(n => n.parent_id === id).length
		+ state.folders.filter(f => f.parent_id === id).reduce((sum, f) => sum + countNotes(f.id), 0);

	function render() {
		const root = document.getElementById('ot-root');
		if (!root || !state || editing || drag) return;
		const open = new Set(state.expanded);
		const list = el('div', 'ot-list');
		const scroll = root.querySelector('.ot-list')?.scrollTop || 0;
		const walk = (parent, depth, inherited) => {
			state.folders.filter(f => f.parent_id === parent).sort(byTitle).forEach(f => {
				const color = f.color || inherited;
				const node = row(depth, color, { folder: f.id });
				node.draggable = true;
				const dot = color ? el('span', 'ot-dot') : '';
				if (dot) dot.style.background = color;
				const filled = state.folders.some(c => c.parent_id === f.id) || state.notes.some(n => n.parent_id === f.id);
				node.append(arrow(filled ? open.has(f.id) : null), dot, el('span', 'ot-title', `${f.emoji} ${f.title || state.t.untitled}`.trim()), count(countNotes(f.id)));
				list.append(node);
				if (!open.has(f.id)) return;
				walk(f.id, depth + 1, color);
				state.notes.filter(n => n.parent_id === f.id).sort(byTitle).forEach(n => {
					const item = row(depth + 1, color, { note: n.id, parent: f.id });
					item.draggable = true;
					if (n.id === state.selected) item.classList.add('ot-selected');
					const kind = n.is_todo ? (n.todo_completed ? 'done' : 'todo') : 'note';
					item.append(el('span', 'ot-arrow'), icon(kind), el('span', 'ot-title', n.title || state.t.untitled));
					list.append(item);
				});
			});
		};
		if (showAll) {
			[...state.notes].sort((a, b) => b.user_updated_time - a.user_updated_time)
				.forEach(n => list.append(noteRow(n, 0, '', { parent: n.parent_id })));
		} else {
		if (state.conflicts.length) {
			const bad = row(0, '', { conflictRoot: '1' });
			bad.classList.add('ot-conflicts');
			bad.append(arrow(conflictsOpen), icon('conflict'), el('span', 'ot-title', state.t.conflicts), count(state.conflicts.length));
			list.append(bad);
			if (conflictsOpen) state.conflicts.forEach(n => list.append(noteRow(n, 1, '', { conflict: '1' })));
		}
		walk('', 0, '');

		const branch = (depth, open, label, data) => {
			const node = row(depth, '', data);
			node.append(arrow(open), el('span', 'ot-title', label));
			list.append(node);
			return node;
		};
		const head = row(0, '', { trashRoot: '1' });
		const hasTrash = state.trash.folders.length + state.trash.notes.length > 0;
		head.append(arrow(hasTrash ? trashOpen : null), icon('trash'), el('span', 'ot-title', state.t.trash));
		list.append(head);
		if (trashOpen) {
			const { folders, notes } = state.trash;
			const ids = new Set(folders.map(f => f.id));
			const add = (kind, item, depth) => {
				const node = row(depth, '', { [TRASH]: kind, id: item.id });
				node.append(el('span', 'ot-arrow'), icon(kind), el('span', 'ot-title', item.title || state.t.untitled));
				list.append(node);
			};
			const walkTrash = (f, depth) => {
				add('folder', f, depth);
				folders.filter(c => c.parent_id === f.id).sort(byTitle).forEach(c => walkTrash(c, depth + 1));
				notes.filter(n => n.parent_id === f.id).sort(byTitle).forEach(n => add('note', n, depth + 1));
			};
			folders.filter(f => !ids.has(f.parent_id)).sort(byTitle).forEach(f => walkTrash(f, 1));
			notes.filter(n => !ids.has(n.parent_id)).sort(byTitle).forEach(n => add('note', n, 1));
		}

		const section = branch(0, state.tags.length ? state.tagsOpen : null, state.t.tags, { tagRoot: '1' });
		section.classList.add('ot-section');
		section.firstChild.after(icon('tag'));
		if (state.tagsOpen) {
			[...state.tags].sort(byTitle).forEach(tag => {
				const ids = new Set(state.tagNotes[tag.id]);
				const tagged = state.notes.filter(n => ids.has(n.id));
				const open = state.openTags.includes(tag.id);
				branch(0, tagged.length ? open : null, tag.title, { tag: tag.id }).append(count(tagged.length));
				if (!open) return;
				tagged.sort(byTitle).forEach(n => {
					const item = row(1, '', { note: n.id, inTag: tag.id });
					item.draggable = true;
					if (n.id === state.selected) item.classList.add('ot-selected');
					item.append(el('span', 'ot-arrow'), icon('note'), el('span', 'ot-title', n.title || state.t.untitled));
					list.append(item);
				});
			});
		}

		}

		const header = el('div', 'ot-header');
		const headerButton = (label, title, message) => {
			const button = el('button', '', label);
			button.title = title;
			button.onclick = () => send(message);
			return button;
		};
		const allButton = el('button', showAll ? 'ot-active' : '');
		allButton.title = state.t.all;
		allButton.append(icon('all'));
		allButton.onclick = () => { showAll = !showAll; render(); };
		header.append(el('span', 'ot-heading', showAll ? state.t.all : state.t.title), allButton, headerButton('⇅', state.t.collapse, { type: 'collapseAll' }), headerButton('+', state.t.newRoot, { type: 'newFolder' }));
		const footer = el('div', 'ot-footer');
		if (state.sync.time) footer.append(el('div', 'ot-status', `${state.sync.errors ? state.t.failed : state.t.done}: ${state.sync.time}`));
		const button = el('button', 'ot-sync', state.sync.running ? `✕ ${state.t.cancel}` : `⟳ ${state.t.sync}`);
		button.onclick = () => send({ type: 'sync' });
		footer.append(button);
		root.replaceChildren(header, list, footer);
		list.scrollTop = scroll;
	}

	async function send(message) {
		const next = await webviewApi.postMessage(message);
		if (next) { state = next; render(); }
	}

	function startRename(target) {
		const kind = target.dataset.tag ? 'tag' : target.dataset.folder ? 'folder' : 'note';
		const id = target.dataset.tag || target.dataset.folder || target.dataset.note;
		const item = { tag: state.tags, folder: state.folders, note: state.notes }[kind].find(x => x.id === id);
		if (!item) return;
		editing = true;
		target.draggable = false;
		const input = el('input', 'ot-input');
		input.value = item.title;
		target.querySelector('.ot-title').replaceWith(input);
		input.focus();
		input.select();
		const finish = save => {
			if (!editing) return;
			editing = false;
			const title = input.value.trim();
			if (save && title && title !== item.title) send({ type: 'rename', kind, id, title });
			else render();
		};
		input.onkeydown = e => {
			if (e.key === 'Enter') finish(true);
			if (e.key === 'Escape') finish(false);
		};
		input.onblur = () => finish(true);
	}

	// Formats of the stock Export submenu; JEX is offered for notebooks only
	const FORMATS = {
		folder: [['JEX', 'jex'], ['RAW', 'raw'], ['Markdown', 'md'], ['Markdown + Front Matter', 'md_frontmatter'], ['htmlFile', 'html', true], ['htmlDir', 'html']],
		note: [['RAW', 'raw'], ['Markdown', 'md'], ['Markdown + Front Matter', 'md_frontmatter'], ['htmlDir', 'html']],
	};

	// Second level next to its parent item. The panel is a frame, so the menu cannot leave it
	function showExport(item, kind, id, title) {
		if (document.querySelector('.ot-sub')) return;
		const sub = el('div', 'ot-menu ot-sub');
		const add = (label, message) => {
			const button = el('button', '', label);
			button.onclick = () => { closeMenu(); send(message); };
			sub.append(button);
		};
		FORMATS[kind].forEach(([label, format, file]) => add(state.t[label] || label, { type: 'export', kind, id, title, format, file }));
		if (kind === 'note') add('PDF', { type: 'command', name: 'pdf', id });
		document.body.append(sub);
		const from = item.getBoundingClientRect();
		const width = sub.offsetWidth;
		const height = sub.offsetHeight;
		// Beside the menu when there is room, else below or above the item so it stays visible
		let left = from.right + width <= window.innerWidth ? from.right : from.left - width;
		let top = from.top;
		if (left < 0) {
			left = window.innerWidth - width - 4;
			top = from.bottom + height <= window.innerHeight ? from.bottom : from.top - height;
		}
		sub.style.left = `${Math.max(0, left)}px`;
		sub.style.top = `${Math.max(0, Math.min(top, window.innerHeight - height))}px`;
	}

	// Menu groups follow the stock sidebar and note list, notebook colors go last
	function showMenu(event, target) {
		closeMenu();
		const data = target ? target.dataset : {};
		if (data.tagRoot || data.conflictRoot) return;
		const menu = el('div', 'ot-menu');
		let gap = false;
		const separator = () => { gap = menu.childElementCount > 0; };
		const append = node => {
			if (gap) menu.append(el('hr'));
			gap = false;
			menu.append(node);
		};
		const add = (label, message, action, className) => {
			const button = el('button', className, label);
			button.onclick = click => { click.stopPropagation(); closeMenu(); if (action) action(); else send(message); };
			append(button);
		};
		const addExport = (kind, id, name) => {
			const button = el('button', 'ot-parent', state.t.export);
			button.onmouseenter = button.onclick = () => showExport(button, kind, id, name);
			append(button);
		};
		menu.onmouseover = over => {
			const hovered = over.target.closest('button');
			if (hovered && !hovered.classList.contains('ot-parent')) document.querySelector('.ot-sub')?.remove();
		};
		const title = () => target.querySelector('.ot-title').textContent;
		const remove = (kind, id) => add(state.t.del, { type: 'delete', kind, id, title: title() }, null, 'ot-danger');

		if (data[TRASH] || data.trashRoot) {
			if (data[TRASH]) add(state.t.restore, { type: 'restore', kind: data[TRASH], id: data.id });
			if (data[TRASH] === 'note') add(state.t.purge, { type: 'purge', id: data.id }, null, 'ot-danger');
			separator();
			add(state.t.empty, { type: 'emptyTrash' }, null, 'ot-danger');
		} else if (data.conflict) {
			remove('note', data.note);
		} else if (data.tag) {
			add(state.t.rename, null, () => startRename(target));
			remove('tag', data.tag);
		} else if (data.note) {
			const id = data.note;
			const name = title();
			const run = (label, command) => add(label, { type: 'command', name: command, id });
			if (data.parent) add(state.t.newNote, { type: 'newNote', id: data.parent });
			separator();
			add(state.t.rename, null, () => startRename(target));
			add(state.t.editTags, { type: 'setTags', id: data.note });
			run(state.t.move, 'move');
			run(state.t.duplicate, 'duplicate');
			run(state.t.toggleType, 'toggleType');
			if (data.inTag) add(state.t.untag, { type: 'untag', id: data.note, tag: data.inTag });
			separator();
			run(state.t.newWindow, 'newWindow');
			run(state.t.external, 'external');
			add(state.t.copyMd, { type: 'copyMd', id, title: name });
			add(state.t.copyLink, { type: 'copyLink', kind: 'note', id });
			addExport('note', id, name);
			run(state.t.properties, 'properties');
			separator();
			remove('note', data.note);
		} else if (data.folder) {
			const id = data.folder;
			add(state.t.newNote, { type: 'newNote', id });
			add(state.t.newSub, { type: 'newFolder', id });
			separator();
			add(state.t.move, { type: 'command', name: 'move', id });
			add(state.t.edit, { type: 'command', name: 'edit', id });
			remove('folder', id);
			separator();
			const name = state.folders.find(f => f.id === id).title;
			addExport('folder', id, name);
			add(state.t.copyLink, { type: 'copyLink', kind: 'folder', id });
			separator();
			const swatches = el('div', 'ot-swatches');
			[...COLORS, ''].forEach(color => {
				const button = el('button', color ? '' : 'ot-nocolor');
				button.style.background = color;
				if (!color) button.title = state.t.noColor;
				button.onclick = () => { closeMenu(); send({ type: 'color', id, color }); };
				swatches.append(button);
			});
			append(swatches);
		} else {
			add(state.t.newRoot, { type: 'newFolder' });
		}
		place(menu, event);
	}

	function place(menu, event) {
		window.focus(); // without focus there is no blur to close the menu
		document.body.append(menu);
		menu.style.left = `${Math.max(0, Math.min(event.clientX, window.innerWidth - menu.offsetWidth))}px`;
		menu.style.top = `${Math.max(0, Math.min(event.clientY, window.innerHeight - menu.offsetHeight))}px`;
	}

	document.addEventListener('click', event => {
		if (event.target.closest('.ot-menu, .ot-input')) return;
		closeMenu();
		const target = event.target.closest('.ot-row');
		if (!target) return;
		if (target.dataset.conflictRoot) { conflictsOpen = !conflictsOpen; render(); return; }
		if (target.dataset.tagRoot) { send({ type: 'toggleTags' }); return; }
		if (target.dataset.tag) { send({ type: 'toggleTag', id: target.dataset.tag }); return; }
		if (target.dataset.trashRoot) { trashOpen = !trashOpen; render(); return; }
		if (target.dataset[TRASH]) return;
		if (target.dataset.folder) send({ type: 'toggle', id: target.dataset.folder });
		else send({ type: 'open', id: target.dataset.note });
	});
	document.addEventListener('contextmenu', event => {
		event.preventDefault();
		if (state) showMenu(event, event.target.closest('.ot-row'));
	});
	document.addEventListener('keydown', event => { if (event.key === 'Escape') closeMenu(); });
	// Drop target: a notebook (a note row stands for its notebook) or the empty area (top level)
	const dropTarget = event => {
		if (!drag || !event.target.closest('.ot-list')) return null;
		const target = event.target.closest('.ot-row');
		if (!target) return drag.kind === 'folder' ? '' : null;
		if (target.dataset.tag) return drag.kind === 'note' ? `tag:${target.dataset.tag}` : null;
		return target.dataset.folder || target.dataset.parent || null;
	};
	const clearMark = () => document.querySelectorAll('.ot-drop').forEach(n => n.classList.remove('ot-drop'));
	document.addEventListener('dragstart', event => {
		const target = event.target.closest('.ot-row');
		drag = target.dataset.folder ? { kind: 'folder', id: target.dataset.folder } : { kind: 'note', id: target.dataset.note };
		event.dataTransfer.setData('text/plain', drag.id);
	});
	document.addEventListener('dragover', event => {
		clearMark();
		if (dropTarget(event) === null) return;
		event.preventDefault();
		event.target.closest('.ot-row')?.classList.add('ot-drop');
	});
	document.addEventListener('drop', event => {
		event.preventDefault();
		const to = dropTarget(event);
		const moved = drag;
		drag = null;
		clearMark();
		if (moved && to !== null) send({ type: 'move', ...moved, ...(to.startsWith('tag:') ? { tag: to.slice(4) } : { to }) });
	});
	document.addEventListener('dragend', () => { drag = null; clearMark(); render(); });
	// Clicks outside the panel (editor, other columns) only show up here as a lost focus
	window.addEventListener('blur', closeMenu);
	document.addEventListener('mousedown', event => {
		if (!event.target.closest('.ot-menu')) closeMenu();
	}, true);
	// Tooltip with the full name, only when it is cut off
	document.addEventListener('mouseover', event => {
		const title = event.target.closest('.ot-row')?.querySelector('.ot-title');
		if (title) title.parentElement.title = title.scrollWidth > title.clientWidth ? title.textContent : '';
	});
	webviewApi.onMessage(event => { state = event.message; render(); });

	// The script can load before the panel HTML is in place
	const start = () => (document.getElementById('ot-root') ? send({ type: 'state' }) : setTimeout(start, 50));
	start();
})();
