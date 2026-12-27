/* global webviewApi */
(() => {
	const COLORS = ['#e53935', '#fb8c00', '#fdd835', '#00b96b', '#00acc1', '#1e88e5', '#6a00f4', '#d81b60'];
	let state = null;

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

	function render() {
		const root = document.getElementById('ot-root');
		if (!root || !state) return;
		const open = new Set(state.expanded);
		const list = el('div', 'ot-list');
		const scroll = root.querySelector('.ot-list')?.scrollTop || 0;
		const walk = (parent, depth, inherited) => {
			state.folders.filter(f => f.parent_id === parent).sort(byTitle).forEach(f => {
				const color = f.color || inherited;
				const node = row(depth, color, { folder: f.id });
				const dot = el('span', 'ot-dot');
				dot.style.background = color || 'transparent';
				node.append(el('span', 'ot-arrow', open.has(f.id) ? '▾' : '▸'), dot, el('span', 'ot-title', `${f.emoji} ${f.title || state.t.untitled}`.trim()));
				list.append(node);
				if (!open.has(f.id)) return;
				walk(f.id, depth + 1, color);
				state.notes.filter(n => n.parent_id === f.id).sort(byTitle).forEach(n => {
					const item = row(depth + 1, color, { note: n.id, parent: f.id });
					if (n.id === state.selected) item.classList.add('ot-selected');
					const icon = n.is_todo ? (n.todo_completed ? '☑' : '☐') : '📄';
					item.append(el('span', 'ot-arrow'), el('span', 'ot-title', `${icon} ${n.title || state.t.untitled}`));
					list.append(item);
				});
			});
		};
		walk('', 0, '');
		const footer = el('div', 'ot-footer');
		if (state.sync.time) footer.append(el('div', 'ot-status', `${state.sync.errors ? state.t.failed : state.t.done}: ${state.sync.time}`));
		const button = el('button', 'ot-sync', state.sync.running ? `✕ ${state.t.cancel}` : `⟳ ${state.t.sync}`);
		button.onclick = () => send({ type: 'sync' });
		footer.append(button);
		root.replaceChildren(list, footer);
		list.scrollTop = scroll;
	}

	async function send(message) {
		const next = await webviewApi.postMessage(message);
		if (next) { state = next; render(); }
	}

	function showMenu(event, target) {
		closeMenu();
		const menu = el('div', 'ot-menu');
		const folder = target && (target.dataset.folder || target.dataset.parent);
		const add = (label, message) => {
			const button = el('button', '', label);
			button.onclick = () => { closeMenu(); send(message); };
			menu.append(button);
		};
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
		document.body.append(menu);
		menu.style.left = `${Math.max(0, Math.min(event.clientX, window.innerWidth - menu.offsetWidth))}px`;
		menu.style.top = `${Math.max(0, Math.min(event.clientY, window.innerHeight - menu.offsetHeight))}px`;
	}

	document.addEventListener('click', event => {
		if (event.target.closest('.ot-menu')) return;
		closeMenu();
		const target = event.target.closest('.ot-row');
		if (!target) return;
		if (target.dataset.folder) send({ type: 'toggle', id: target.dataset.folder });
		else send({ type: 'open', id: target.dataset.note });
	});
	document.addEventListener('contextmenu', event => {
		event.preventDefault();
		if (state) showMenu(event, event.target.closest('.ot-row'));
	});
	document.addEventListener('keydown', event => { if (event.key === 'Escape') closeMenu(); });
	webviewApi.onMessage(event => { state = event.message; render(); });

	// The script can load before the panel HTML is in place
	const start = () => (document.getElementById('ot-root') ? send({ type: 'state' }) : setTimeout(start, 50));
	start();
})();
