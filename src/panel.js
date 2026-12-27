/* global webviewApi */
(() => {
	const COLORS = ['#e53935', '#fb8c00', '#fdd835', '#00b96b', '#00acc1', '#1e88e5', '#6a00f4', '#d81b60'];
	let state = null;
	let editing = false;
	let drag = null;
	const TRASH = 'trash';
	let trashOpen = false;

	const el = (tag, className, text) => {
		const node = document.createElement(tag);
		if (className) node.className = className;
		if (text) node.textContent = text;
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
				const dot = el('span', 'ot-dot');
				dot.style.background = color || 'transparent';
				const filled = state.folders.some(c => c.parent_id === f.id) || state.notes.some(n => n.parent_id === f.id);
				node.append(arrow(filled ? open.has(f.id) : null), dot, el('span', 'ot-title', `${f.emoji} ${f.title || state.t.untitled}`.trim()));
				list.append(node);
				if (!open.has(f.id)) return;
				walk(f.id, depth + 1, color);
				state.notes.filter(n => n.parent_id === f.id).sort(byTitle).forEach(n => {
					const item = row(depth + 1, color, { note: n.id, parent: f.id });
					item.draggable = true;
					if (n.id === state.selected) item.classList.add('ot-selected');
					const icon = n.is_todo ? (n.todo_completed ? '☑' : '☐') : '📄';
					item.append(el('span', 'ot-arrow'), el('span', 'ot-title', `${icon} ${n.title || state.t.untitled}`));
					list.append(item);
				});
			});
		};
		walk('', 0, '');

		const branch = (depth, open, label, data) => {
			const node = row(depth, '', data);
			node.append(arrow(open), el('span', 'ot-title', label));
			list.append(node);
			return node;
		};
		const head = row(0, '', { trashRoot: '1' });
		const hasTrash = state.trash.folders.length + state.trash.notes.length > 0;
		head.append(arrow(hasTrash ? trashOpen : null), el('span', 'ot-title', `🗑 ${state.t.trash}`));
		list.append(head);
		if (trashOpen) {
			const { folders, notes } = state.trash;
			const ids = new Set(folders.map(f => f.id));
			const add = (kind, item, depth, icon) => {
				const node = row(depth, '', { [TRASH]: kind, id: item.id });
				node.append(el('span', 'ot-arrow'), el('span', 'ot-title', `${icon} ${item.title || state.t.untitled}`));
				list.append(node);
			};
			const walkTrash = (f, depth) => {
				add('folder', f, depth, '📁');
				folders.filter(c => c.parent_id === f.id).sort(byTitle).forEach(c => walkTrash(c, depth + 1));
				notes.filter(n => n.parent_id === f.id).sort(byTitle).forEach(n => add('note', n, depth + 1, '📄'));
			};
			folders.filter(f => !ids.has(f.parent_id)).sort(byTitle).forEach(f => walkTrash(f, 1));
			notes.filter(n => !ids.has(n.parent_id)).sort(byTitle).forEach(n => add('note', n, 1, '📄'));
		}

		branch(0, state.tags.length ? state.tagsOpen : null, `🏷 ${state.t.tags}`, { tagRoot: '1' }).classList.add('ot-section');
		if (state.tagsOpen) {
			[...state.tags].sort(byTitle).forEach(tag => {
				const ids = new Set(state.tagNotes[tag.id]);
				const tagged = state.notes.filter(n => ids.has(n.id));
				const open = state.openTags.includes(tag.id);
				branch(0, tagged.length ? open : null, tag.title, { tag: tag.id });
				if (!open) return;
				tagged.sort(byTitle).forEach(n => {
					const item = row(1, '', { note: n.id, inTag: tag.id });
					item.draggable = true;
					if (n.id === state.selected) item.classList.add('ot-selected');
					item.append(el('span', 'ot-arrow'), el('span', 'ot-title', `📄 ${n.title || state.t.untitled}`));
					list.append(item);
				});
			});
		}

		const header = el('div', 'ot-header');
		const icon = (label, title, message) => {
			const button = el('button', '', label);
			button.title = title;
			button.onclick = () => send(message);
			return button;
		};
		header.append(el('span', 'ot-heading', state.t.title), icon('⇅', state.t.collapse, { type: 'collapseAll' }), icon('+', state.t.newRoot, { type: 'newFolder' }));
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

	function showMenu(event, target) {
		closeMenu();
		const menu = el('div', 'ot-menu');
		const folder = target && (target.dataset.folder || target.dataset.parent);
		const add = (label, message, action) => {
			const button = el('button', '', label);
			button.onclick = () => { closeMenu(); if (action) action(); else send(message); };
			menu.append(button);
		};
		const trashed = target && target.dataset[TRASH];
		if (trashed || (target && target.dataset.trashRoot)) {
			if (trashed) {
				const id = target.dataset.id;
				add(state.t.restore, { type: 'restore', kind: trashed, id });
				if (trashed === 'note') add(state.t.purge, { type: 'purge', id });
			}
			add(state.t.empty, { type: 'emptyTrash' });
			return place(menu, event);
		}
		if (target && target.dataset.tagRoot) return;
		if (target && target.dataset.tag) {
			add(state.t.rename, null, () => startRename(target));
			add(state.t.del, { type: 'delete', kind: 'tag', id: target.dataset.tag, title: target.querySelector('.ot-title').textContent });
			return place(menu, event);
		}
		if (target && target.dataset.note) {
			add(state.t.editTags, { type: 'setTags', id: target.dataset.note });
			if (target.dataset.inTag) add(state.t.untag, { type: 'untag', id: target.dataset.note, tag: target.dataset.inTag });
		}
		if (target && target.dataset.folder) {
			const swatches = el('div', 'ot-swatches');
			COLORS.forEach(color => {
				const button = el('button');
				button.style.background = color;
				button.onclick = () => { closeMenu(); send({ type: 'color', id: folder, color }); };
				swatches.append(button);
			});
			menu.append(swatches);
			add(state.t.noColor, { type: 'color', id: folder, color: '' });
		}
		if (folder) {
			add(state.t.newNote, { type: 'newNote', id: folder });
			add(state.t.newSub, { type: 'newFolder', id: folder });
		}
		add(state.t.newRoot, { type: 'newFolder' });
		if (target) {
			const kind = target.dataset.folder ? 'folder' : 'note';
			const id = target.dataset.folder || target.dataset.note;
			const title = target.querySelector('.ot-title').textContent;
			add(state.t.rename, null, () => startRename(target));
			add(state.t.del, { type: 'delete', kind, id, title });
		}
		place(menu, event);
	}

	function place(menu, event) {
		document.body.append(menu);
		menu.style.left = `${Math.max(0, Math.min(event.clientX, window.innerWidth - menu.offsetWidth))}px`;
		menu.style.top = `${Math.max(0, Math.min(event.clientY, window.innerHeight - menu.offsetHeight))}px`;
	}

	document.addEventListener('click', event => {
		if (event.target.closest('.ot-menu, .ot-input')) return;
		closeMenu();
		const target = event.target.closest('.ot-row');
		if (!target) return;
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
	webviewApi.onMessage(event => { state = event.message; render(); });

	// The script can load before the panel HTML is in place
	const start = () => (document.getElementById('ot-root') ? send({ type: 'state' }) : setTimeout(start, 50));
	start();
})();
