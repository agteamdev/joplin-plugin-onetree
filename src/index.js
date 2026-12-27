/* global joplin */
const FOLDER = 2; // Joplin ModelType.Folder
const COLOR_KEY = 'color';
const STRINGS = {
	en: { newNote: 'New note', newSub: 'New sub-notebook', newRoot: 'New notebook', noColor: 'No color (inherit)', toggle: 'One Tree: show/hide panel', columns: 'One Tree: show/hide standard sidebar and note list', untitled: 'Untitled', loading: 'Loading…', sync: 'Synchronise', cancel: 'Cancel', done: 'Completed', failed: 'Completed with errors' },
	ru: { newNote: 'Новая заметка', newSub: 'Новый подблокнот', newRoot: 'Новый блокнот', noColor: 'Без цвета (наследовать)', toggle: 'One Tree: показать/скрыть панель', columns: 'One Tree: показать/скрыть штатные боковую панель и список заметок', untitled: 'Без названия', loading: 'Загрузка…', sync: 'Синхронизировать', cancel: 'Отмена', done: 'Завершено', failed: 'Завершено с ошибками' },
	uk: { newNote: 'Нова нотатка', newSub: 'Новий піднотатник', newRoot: 'Новий нотатник', noColor: 'Без кольору (успадкувати)', toggle: 'One Tree: показати/сховати панель', columns: 'One Tree: показати/сховати штатні бічну панель і список нотаток', untitled: 'Без назви', loading: 'Завантаження…', sync: 'Синхронізувати', cancel: 'Скасувати', done: 'Завершено', failed: 'Завершено з помилками' },
};

async function fetchAll(path, fields) {
	const items = [];
	let page = 1;
	let res;
	do {
		res = await joplin.data.get(path, { fields, page: page++, limit: 100 });
		items.push(...res.items);
	} while (res.has_more);
	return items;
}

async function locale() {
	if (joplin.settings.globalValues) return (await joplin.settings.globalValues(['locale']))[0];
	return joplin.settings.globalValue('locale');
}

joplin.plugins.register({
	onStart: async function() {
		const lang = String(await locale() || 'en').replace('_', '-');
		const t = STRINGS[lang.slice(0, 2)] || STRINGS.en;
		const sync = { running: false, time: '', errors: false };
		await joplin.settings.registerSettings({
			expanded: { type: 2, value: '[]', public: false, label: 'Expanded notebooks' },
		});
		let expanded = new Set();
		try { expanded = new Set(JSON.parse(await joplin.settings.value('expanded'))); } catch (e) { console.warn('One Tree: bad state', e); }
		const saveExpanded = () => joplin.settings.setValue('expanded', JSON.stringify([...expanded]));
		const colors = new Map();
		let lastSelected = '';
		let lastSent = '';

		async function getState() {
			const folders = await fetchAll(['folders'], 'id,parent_id,title,icon');
			const notes = await fetchAll(['notes'], 'id,parent_id,title,is_todo,todo_completed');
			await Promise.all(folders.map(async f => colors.set(f.id, (await joplin.data.userDataGet(FOLDER, f.id, COLOR_KEY)) || '')));
			const note = await joplin.workspace.selectedNote();
			const selected = note ? note.id : '';

			// Reveal the note only when the selection changes, so manual collapsing sticks
			if (selected && selected !== lastSelected) {
				const parents = new Map(folders.map(f => [f.id, f.parent_id]));
				let id = note.parent_id;
				let changed = false;
				while (parents.has(id)) {
					if (!expanded.has(id)) { expanded.add(id); changed = true; }
					id = parents.get(id);
				}
				if (changed) await saveExpanded();
			}
			lastSelected = selected;

			return {
				t,
				sync: { ...sync },
				selected,
				expanded: [...expanded],
				notes,
				folders: folders.map(f => {
					let emoji = '';
					try { emoji = JSON.parse(f.icon).emoji || ''; } catch (e) { /* no icon set */ }
					return { id: f.id, parent_id: f.parent_id, title: f.title, emoji, color: colors.get(f.id) };
				}),
			};
		}

		const panel = await joplin.views.panels.create('oneTreePanel');
		await joplin.views.panels.setHtml(panel, `<div id="ot-root">${t.loading}</div>`);
		await joplin.views.panels.addScript(panel, './panel.css');
		await joplin.views.panels.addScript(panel, './panel.js');

		async function refresh() {
			const state = await getState();
			const json = JSON.stringify(state);
			if (json === lastSent) return;
			lastSent = json;
			joplin.views.panels.postMessage(panel, state);
		}

		await joplin.views.panels.onMessage(panel, async msg => {
			if (msg.type === 'toggle') {
				if (!expanded.delete(msg.id)) expanded.add(msg.id);
				await saveExpanded();
			} else if (msg.type === 'open') {
				await joplin.commands.execute('openNote', msg.id);
			} else if (msg.type === 'color') {
				if (msg.color) await joplin.data.userDataSet(FOLDER, msg.id, COLOR_KEY, msg.color);
				else await joplin.data.userDataDelete(FOLDER, msg.id, COLOR_KEY);
			} else if (msg.type === 'newNote') {
				const note = await joplin.data.post(['notes'], null, { title: '', parent_id: msg.id });
				await joplin.commands.execute('openNote', note.id);
			} else if (msg.type === 'sync') {
				// The command toggles: it starts a sync, or cancels the running one
				const result = await joplin.commands.execute('synchronize');
				if (result === 'sync') sync.running = true;
			} else if (msg.type === 'newFolder') {
				await joplin.commands.execute('newFolder', msg.id || null);
			}
			return getState();
		});

		await joplin.commands.register({
			name: 'oneTreeToggle',
			label: t.toggle,
			execute: async () => joplin.views.panels.show(panel, !(await joplin.views.panels.visible(panel))),
		});
		await joplin.commands.register({
			name: 'oneTreeColumns',
			label: t.columns,
			execute: async () => {
				await joplin.commands.execute('toggleSideBar');
				await joplin.commands.execute('toggleNoteList');
			},
		});
		await joplin.views.menuItems.create('oneTreeToggleItem', 'oneTreeToggle', 'view');
		await joplin.views.menuItems.create('oneTreeColumnsItem', 'oneTreeColumns', 'view');

		let busy = false;
		const safeRefresh = async () => {
			if (busy) return;
			busy = true;
			try { await refresh(); } catch (e) { console.error('One Tree:', e); } finally { busy = false; }
		};
		await joplin.workspace.onNoteSelectionChange(safeRefresh);
		await joplin.workspace.onNoteChange(safeRefresh);
		await joplin.workspace.onSyncComplete(async event => {
			sync.running = false;
			sync.errors = !!(event && event.withErrors);
			sync.time = new Date().toLocaleString(lang);
			await safeRefresh();
		});
		try {
			await joplin.workspace.onSyncStart(async () => {
				sync.running = true;
				await safeRefresh();
			});
		} catch (e) { console.warn('One Tree: no sync start event in this Joplin version', e); }
		// The plugin API has no notebook change event, so poll as well
		setInterval(safeRefresh, 5000);
	},
});
