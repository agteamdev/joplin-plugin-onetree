/* global joplin */
const FOLDER = 2; // Joplin ModelType.Folder
const COLOR_KEY = 'color';
const STRINGS = {
	en: { newNote: 'New note', newSub: 'New sub-notebook', newRoot: 'New notebook', noColor: 'No color (inherit)', toggle: 'One Tree: show/hide panel', columns: 'One Tree: show/hide standard sidebar and note list', untitled: 'Untitled', loading: 'Loading…', sync: 'Synchronise', cancel: 'Cancel', done: 'Completed', failed: 'Completed with errors', title: 'Notebooks', move: 'Move to notebook…', edit: 'Edit', duplicate: 'Duplicate', toggleType: 'Switch between note and to-do', newWindow: 'Open in new window', external: 'Edit in external editor', copyMd: 'Copy Markdown link', copyLink: 'Copy external link', export: 'Export', properties: 'Note properties', all: 'All notes', conflicts: 'Conflicts', tags: 'Tags', editTags: 'Tags…', untag: 'Remove this tag', collapse: 'Collapse / expand all', rename: 'Rename', del: 'Delete', trash: 'Trash', restore: 'Restore', purge: 'Delete permanently', empty: 'Empty trash', askDelete: 'Move to trash', askMove: 'Move the notebook' },
	ru: { newNote: 'Новая заметка', newSub: 'Новый подблокнот', newRoot: 'Новый блокнот', noColor: 'Без цвета (наследовать)', toggle: 'One Tree: показать/скрыть панель', columns: 'One Tree: показать/скрыть штатные боковую панель и список заметок', untitled: 'Без названия', loading: 'Загрузка…', sync: 'Синхронизировать', cancel: 'Отмена', done: 'Завершено', failed: 'Завершено с ошибками', title: 'Блокноты', move: 'Переместить в блокнот…', edit: 'Правка', duplicate: 'Дублировать', toggleType: 'Переключить: заметка / задача', newWindow: 'Открыть в новом окне', external: 'Изменить во внешнем редакторе', copyMd: 'Копировать ссылку Markdown', copyLink: 'Копировать внешнюю ссылку', export: 'Экспорт', properties: 'Свойства заметки', all: 'Все заметки', conflicts: 'Конфликты', tags: 'Теги', editTags: 'Теги…', untag: 'Убрать этот тег', collapse: 'Свернуть / развернуть все', rename: 'Переименовать', del: 'Удалить', trash: 'Корзина', restore: 'Восстановить', purge: 'Удалить навсегда', empty: 'Очистить корзину', askDelete: 'Переместить в корзину', askMove: 'Переместить блокнот' },
	uk: { newNote: 'Нова нотатка', newSub: 'Новий піднотатник', newRoot: 'Новий нотатник', noColor: 'Без кольору (успадкувати)', toggle: 'One Tree: показати/сховати панель', columns: 'One Tree: показати/сховати штатні бічну панель і список нотаток', untitled: 'Без назви', loading: 'Завантаження…', sync: 'Синхронізувати', cancel: 'Скасувати', done: 'Завершено', failed: 'Завершено з помилками', title: 'Нотатники', move: 'Перемістити в нотатник…', edit: 'Редагувати', duplicate: 'Дублювати', toggleType: 'Перемкнути: нотатка / завдання', newWindow: 'Відкрити в новому вікні', external: 'Редагувати в зовнішньому редакторі', copyMd: 'Копіювати посилання Markdown', copyLink: 'Копіювати зовнішнє посилання', export: 'Експорт', properties: 'Властивості нотатки', all: 'Усі нотатки', conflicts: 'Конфлікти', tags: 'Теги', editTags: 'Теги…', untag: 'Прибрати цей тег', collapse: 'Згорнути / розгорнути все', rename: 'Перейменувати', del: 'Видалити', trash: 'Кошик', restore: 'Відновити', purge: 'Видалити назавжди', empty: 'Очистити кошик', askDelete: 'Перемістити в кошик', askMove: 'Перемістити нотатник' },
};

async function fetchAll(path, fields, extra) {
	const items = [];
	let page = 1;
	let res;
	do {
		res = await joplin.data.get(path, { fields, page: page++, limit: 100, ...extra });
		items.push(...res.items);
	} while (res.has_more);
	return items;
}

async function globalSetting(key) {
	if (joplin.settings.globalValues) return (await joplin.settings.globalValues([key]))[0];
	return joplin.settings.globalValue(key);
}

// Date and time in the formats chosen in Joplin settings
function formatDate(date, dateFormat, timeFormat) {
	const two = n => String(n).padStart(2, '0');
	const parts = {
		YYYY: date.getFullYear(), YY: two(date.getFullYear() % 100), MM: two(date.getMonth() + 1), DD: two(date.getDate()), D: date.getDate(),
		HH: two(date.getHours()), h: date.getHours() % 12 || 12, mm: two(date.getMinutes()), A: date.getHours() < 12 ? 'AM' : 'PM',
	};
	return `${dateFormat} ${timeFormat}`.replace(/YYYY|YY|MM|DD|D|HH|h|mm|A/g, key => parts[key]);
}

joplin.plugins.register({
	onStart: async function() {
		const lang = String(await globalSetting('locale') || 'en').replace('_', '-');
		const t = STRINGS[lang.slice(0, 2)] || STRINGS.en;
		const sync = { running: false, time: '', errors: false };
		let syncStart = 0;
		await joplin.settings.registerSettings({
			expanded: { type: 2, value: '[]', public: false, label: 'Expanded notebooks' },
		});
		let expanded = new Set();
		try { expanded = new Set(JSON.parse(await joplin.settings.value('expanded'))); } catch (e) { console.warn('One Tree: bad state', e); }
		const saveExpanded = () => joplin.settings.setValue('expanded', JSON.stringify([...expanded]));
		const colors = new Map();
		let lastSelected = '';
		let lastSent = '';
		let tagsOpen = false;
		const openTags = new Set();

		async function getState() {
			const all = { include_deleted: '1', include_conflicts: '1' }; // Joplin only accepts the string
			const allFolders = await fetchAll(['folders'], 'id,parent_id,title,icon,deleted_time', all);
			const allNotes = await fetchAll(['notes'], 'id,parent_id,title,is_todo,todo_completed,deleted_time,is_conflict,user_updated_time', all);
			const folders = allFolders.filter(f => !f.deleted_time);
			const notes = allNotes.filter(n => !n.deleted_time && !n.is_conflict);
			const conflicts = allNotes.filter(n => !n.deleted_time && n.is_conflict);
			const trash = {
				folders: allFolders.filter(f => f.deleted_time).map(f => ({ id: f.id, parent_id: f.parent_id, title: f.title })),
				notes: allNotes.filter(n => n.deleted_time).map(n => ({ id: n.id, parent_id: n.parent_id, title: n.title })),
			};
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

			const tags = await fetchAll(['tags'], 'id,title');
			const tagNotes = {};
			if (tagsOpen) {
				// All tags, so the panel knows which ones are empty
				for (const tag of tags) {
					tagNotes[tag.id] = (await fetchAll(['tags', tag.id, 'notes'], 'id')).map(n => n.id);
				}
			}

			return {
				tags,
				tagNotes,
				tagsOpen,
				openTags: [...openTags],
				t,
				sync: { ...sync },
				selected,
				expanded: [...expanded],
				notes,
				conflicts,
				trash,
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

		const confirm = async text => (await joplin.views.dialogs.showMessageBox(text)) === 0;
		const pathOf = msg => [`${msg.kind}s`, msg.id];

		async function move(msg) {
			if (msg.kind === 'note' && msg.tag) {
				await joplin.data.post(['tags', msg.tag, 'notes'], null, { id: msg.id });
				return;
			}
			if (msg.kind === 'note') {
				if (msg.to) await joplin.data.put(['notes', msg.id], null, { parent_id: msg.to });
				return;
			}
			const folders = await fetchAll(['folders'], 'id,parent_id,title');
			const byId = new Map(folders.map(f => [f.id, f]));
			// A notebook cannot go into itself or into its own sub-notebook
			for (let id = msg.to; byId.has(id); id = byId.get(id).parent_id) if (id === msg.id) return;
			const folder = byId.get(msg.id);
			if (!folder || folder.parent_id === msg.to) return;
			const target = byId.has(msg.to) ? byId.get(msg.to).title : '/';
			if (await confirm(`${t.askMove} "${folder.title}" → "${target}"?`)) await joplin.data.put(['folders', msg.id], null, { parent_id: msg.to });
		}

		// Stock Joplin commands behind the context menu, with the arguments each one expects
		const COMMANDS = {
			move: id => ['moveToFolder', [id]],
			edit: id => ['openFolderDialog', { isNew: false, folderId: id }],
			duplicate: id => ['duplicateNote', [id]],
			toggleType: id => ['toggleNoteType', [id]],
			newWindow: id => ['openNoteInNewWindow', id],
			external: id => ['startExternalEditing', id],
			properties: id => ['showNoteProperties', id],
			pdf: id => ['exportPdf', [id]],
		};

		async function exportItem(msg) {
			const dirs = await joplin.views.dialogs.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] });
			if (!dirs || !dirs.length) return;
			// JEX and single-file HTML need a file name, the other formats take the directory
			let target = dirs[0];
			if (msg.format === 'jex' || msg.file) {
				const name = msg.title.replace(/[\\/:*?"<>|]/g, '_').trim() || 'export';
				target = `${target}/${name}-${Date.now()}.${msg.format}`;
			}
			await joplin.commands.execute(msg.kind === 'folder' ? 'exportFolders' : 'exportNotes', [msg.id], msg.format, target);
		}

		async function act(msg) {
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
			} else if (msg.type === 'toggleTags') {
				tagsOpen = !tagsOpen;
			} else if (msg.type === 'toggleTag') {
				if (!openTags.delete(msg.id)) openTags.add(msg.id);
			} else if (msg.type === 'setTags') {
				await joplin.commands.execute('setTags', [msg.id]);
			} else if (msg.type === 'untag') {
				await joplin.data.delete(['tags', msg.tag, 'notes', msg.id]);
			} else if (msg.type === 'collapseAll') {
				if (expanded.size) expanded.clear();
				else (await fetchAll(['folders'], 'id')).forEach(f => expanded.add(f.id));
				await saveExpanded();
			} else if (msg.type === 'rename') {
				await joplin.data.put(pathOf(msg), null, { title: msg.title });
			} else if (msg.type === 'delete') {
				if (await confirm(`${t.askDelete}: "${msg.title}"?`)) await joplin.data.delete(pathOf(msg));
			} else if (msg.type === 'move') {
				await move(msg);
			} else if (msg.type === 'restore') {
				await joplin.commands.execute(msg.kind === 'folder' ? 'restoreFolder' : 'restoreNote', [msg.id]);
			} else if (msg.type === 'purge') {
				await joplin.commands.execute('permanentlyDeleteNote', [msg.id]);
			} else if (msg.type === 'emptyTrash') {
				await joplin.commands.execute('emptyTrash');
			} else if (msg.type === 'command') {
				await joplin.commands.execute(...COMMANDS[msg.name](msg.id));
			} else if (msg.type === 'copyMd') {
				await joplin.clipboard.writeText(`[${msg.title.replace(/[[\]]/g, '\\$&')}](:/${msg.id})`);
			} else if (msg.type === 'copyLink') {
				await joplin.clipboard.writeText(`joplin://x-callback-url/open${msg.kind === 'folder' ? 'Folder' : 'Note'}?id=${msg.id}`);
			} else if (msg.type === 'export') {
				await exportItem(msg);
			} else if (msg.type === 'sync') {
				// The command toggles: it starts a sync, or cancels the running one
				const result = await joplin.commands.execute('synchronize');
				if (result === 'sync') { sync.running = true; syncStart = Date.now(); }
			} else if (msg.type === 'newFolder') {
				await joplin.commands.execute('newFolder', msg.id || null);
			}
		}

		await joplin.views.panels.onMessage(panel, async msg => {
			try {
				await act(msg);
			} catch (e) {
				console.error('One Tree:', e);
				await joplin.views.dialogs.showMessageBox(String(e.message || e));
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
			const ms = syncStart ? Date.now() - syncStart : 0;
			const took = ms ? ` (${ms < 1000 ? `${ms}ms` : `${Math.round(ms / 1000)}s`})` : '';
			sync.time = formatDate(new Date(), await globalSetting('dateFormat') || 'DD/MM/YYYY', await globalSetting('timeFormat') || 'HH:mm') + took;
			syncStart = 0;
			await safeRefresh();
		});
		try {
			await joplin.workspace.onSyncStart(async () => {
				sync.running = true;
				syncStart = Date.now();
				await safeRefresh();
			});
		} catch (e) { console.warn('One Tree: no sync start event in this Joplin version', e); }
		// The plugin API has no notebook change event, so poll as well
		setInterval(safeRefresh, 5000);
	},
});
