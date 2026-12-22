// Админ-панель. Все данные вставляются как текст (textContent), а не как HTML:
// имена и сообщения присылают посторонние люди.
const API = '/api/v1';
const $ = (id) => document.getElementById(id);

// ---------- элементы ----------
function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key in node && key !== 'list') node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}
const card = (...children) => h('div', { className: 'card' }, ...children);
const muted = (text) => h('div', { className: 'muted' }, text);
const field = (label, input) => h('label', {}, label, input);
const heading = (title, text) => h('div', { className: 'lead' }, h('h2', {}, title), text ? h('p', { className: 'muted' }, text) : null);

let toastTimer;
function toast(text, bad = false) {
  const node = $('toast');
  node.textContent = text;
  node.className = bad ? 'bad' : '';
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (node.hidden = true), bad ? 6000 : 2500);
}
/** Кнопка с действием: блокируется на время запроса и показывает результат. */
function action(label, run, { done = 'Сохранено', className = '' } = {}) {
  const button = h('button', { type: 'button', className }, label);
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      if ((await run()) !== false && done) toast(done);
    } catch (error) {
      if (error !== LOGGED_OUT) toast(error.text ?? 'Не получилось. Попробуйте ещё раз', true);
    }
    button.disabled = false;
  });
  return button;
}

// ---------- форматы ----------
const money = (v) => `${String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0')}\u00A0₸`;
const day = (v) => v.split('-').reverse().join('.');
const moment = (v) =>
  new Date(v).toLocaleString('ru-RU', { timeZone: 'Asia/Aqtau', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const isoDay = (shift = 0) => new Date(Date.now() + 5 * 3600e3 + shift * 864e5).toISOString().slice(0, 10);
function toPhone(text) {
  let d = text.replace(/\D/g, '');
  if (d.length === 11 && d[0] === '8') d = `7${d.slice(1)}`;
  if (d.length === 10) d = `7${d}`;
  return d.length === 11 && d[0] === '7' ? `+${d}` : null;
}
const needPhone = (text) => {
  const phone = toPhone(text);
  if (phone === null) throw { text: 'Введите номер в формате +7 700 000-00-00' };
  return phone;
};

// ---------- запросы ----------
const LOGGED_OUT = { text: '' };
let session = null;
try {
  session = JSON.parse(sessionStorage.getItem('pd.admin'));
} catch {
  // Хранилище недоступно: просто попросим войти.
}
function keep(value) {
  session = value;
  try {
    if (value) sessionStorage.setItem('pd.admin', JSON.stringify(value));
    else sessionStorage.removeItem('pd.admin');
  } catch {
    // Без хранилища вход действует до обновления страницы.
  }
}
async function raw(method, path, body, auth) {
  let response;
  try {
    response = await fetch(API + path, {
      method,
      headers: {
        'ngrok-skip-browser-warning': 'true',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(auth ? { Authorization: `Bearer ${session.access}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw { text: 'Нет связи с сервером' };
  }
  if (response.ok) return response;
  const data = await response.json().catch(() => null);
  throw { status: response.status, code: data?.error?.code, text: data?.error?.message?.ru ?? 'Сервер не отвечает' };
}
let refreshing = null;
async function send(method, path, body) {
  try {
    return await raw(method, path, body, true);
  } catch (error) {
    if (error.status !== 401 && error.status !== 403) throw error;
    if (error.status === 401) {
      refreshing ??= raw('POST', '/auth/refresh', { refreshToken: session.refresh })
        .then((r) => r.json())
        .then((s) => keep({ ...session, access: s.accessToken, refresh: s.refreshToken }))
        .finally(() => (refreshing = null));
      try {
        await refreshing;
        return await raw(method, path, body, true);
      } catch (second) {
        if (second.status !== 401 && second.status !== 403) throw second;
      }
    }
    keep(null);
    start();
    throw LOGGED_OUT;
  }
}
const get = async (path) => (await send('GET', path)).json();
const post = async (path, body) => {
  const response = await send('POST', path, body);
  return response.status === 204 ? null : response.json();
};
const patch = (path, body) => send('PATCH', path, body);
const remove = async (path) => {
  const response = await send('DELETE', path);
  return response.status === 204 ? null : response.json();
};

// ---------- разделы ----------
const STATUS = { active: 'Активен', used: 'Использован', expired: 'Истёк', cancelled: 'Отменён' };

/** Список с кнопкой «Показать ещё». */
function pager(load, render, empty) {
  const list = h('div', { 'aria-live': 'polite' });
  const more = h('button', { type: 'button', hidden: true, onclick: () => next(false) }, 'Показать ещё');
  let offset = 0;
  let turn = 0;
  async function next(fresh) {
    const mine = ++turn;
    if (fresh) offset = 0;
    more.disabled = true;
    try {
      const data = await load(offset);
      if (mine !== turn) return;
      if (fresh) list.replaceChildren();
      list.append(...data.items.map(render));
      offset += data.items.length;
      if (offset === 0) list.append(muted(empty));
      more.hidden = !data.more;
    } catch (error) {
      if (mine === turn && error !== LOGGED_OUT) toast(error.text, true);
    }
    more.disabled = false;
  }
  return { node: h('div', {}, list, more), reload: () => next(true) };
}

function orderCard(o) {
  return card(
    h('div', { className: 'row' },
      h('div', {}, h('b', {}, `#${o.number}-АКТ`), h('span', { className: `badge ${o.status === 'active' ? 'good' : ''}` }, STATUS[o.status])),
      h('span', { className: 'sum' }, `${money(o.totalKzt)} · ${o.paid ? 'оплачен' : 'не оплачен'}`)),
    h('div', { className: 'row muted' }, h('span', {}, `${o.name} · ${o.phoneMasked}`), h('span', {}, `Визит ${day(o.visitDate)} · код ${o.code.slice(0, 3)} ${o.code.slice(3)}`)),
    h('div', { className: 'text' }, o.items.map((i) => `${i.title} × ${i.qty}`).join(' • ')),
    h('div', { className: 'row muted' },
      h('span', {}, `Оформлен ${moment(o.createdAt)} · ${o.paymentTitle}`),
      o.redeemedAt ? h('span', {}, `Вход ${moment(o.redeemedAt)}${o.redeemedBy ? ` · ${o.redeemedBy}` : ''}`) : null),
  );
}

async function ordersView(view) {
  const stats = h('div', { className: 'stats' });
  const q = h('input', { type: 'search', className: 'grow', placeholder: 'Номер заказа, код, телефон или имя', 'aria-label': 'Поиск' });
  const status = h('select', { 'aria-label': 'Статус' }, h('option', { value: '' }, 'Все билеты'), ...Object.entries(STATUS).map(([value, label]) => h('option', { value }, label)));
  const list = pager(async (offset) => {
    const params = new URLSearchParams({ offset });
    if (q.value.trim()) params.set('q', q.value.trim());
    if (status.value) params.set('status', status.value);
    const data = await get(`/admin/orders?${params}`);
    stats.replaceChildren(
      ...[[data.today.orders, 'заказов на сегодня'], [data.today.used, 'уже вошли'], [money(data.today.paidKzt), 'получено за сегодня']].map(([value, label]) =>
        h('div', { className: 'stat' }, h('b', {}, String(value)), h('span', { className: 'muted' }, label))),
    );
    return data;
  }, orderCard, 'Заказов не найдено');
  let timer;
  q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(list.reload, 300); });
  status.addEventListener('change', list.reload);
  view.append(heading('Заказы'), stats, h('div', { className: 'filters' }, q, status), list.node);
  await list.reload();
}

async function statsView(view) {
  const from = h('input', { type: 'date', value: isoDay(-29) });
  const to = h('input', { type: 'date', value: isoDay() });
  const out = h('div');
  const columns = [['orders', 'Заказов'], ['tickets', 'Билетов'], ['used', 'Пришли'], ['missed', 'Не пришли'], ['cancelled', 'Отменены'], ['paidKzt', 'Получено']];
  const period = () => `from=${from.value}&to=${to.value}`;
  const load = async () => {
    const { days } = await get(`/admin/stats?${period()}`);
    const cell = (key, value) => h('td', {}, key === 'paidKzt' ? money(value) : String(value));
    out.replaceChildren(days.length === 0 ? muted('За этот период заказов нет') : h('div', { className: 'scroll' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, 'Дата визита'), ...columns.map(([, label]) => h('th', {}, label)))),
      h('tbody', {}, ...[...days].reverse().map((d) => h('tr', {}, h('td', {}, day(d.date)), ...columns.map(([key]) => cell(key, d[key]))))),
      h('tfoot', {}, h('tr', {}, h('td', {}, 'Итого'), ...columns.map(([key]) => cell(key, days.reduce((sum, d) => sum + d[key], 0))))))));
  };
  const excel = async () => {
    const blob = await (await send('GET', `/admin/export?${period()}`)).blob();
    const url = URL.createObjectURL(blob);
    h('a', { href: url, download: `zakazy_${from.value}_${to.value}.xlsx` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  view.append(
    heading('Статистика', 'По датам визита. В Excel попадают заказы с именами и телефонами: храните файл аккуратно.'),
    h('div', { className: 'filters' }, field('С', from), field('По', to), action('Показать', load, { done: '' }), action('Скачать Excel', excel, { done: '', className: 'primary' })),
    out);
  await load();
}

async function pricesView(view) {
  const { tariffs } = await get('/admin/content');
  view.append(heading('Цены', 'Новая цена появится в приложении, когда человек его откроет. Уже оформленные билеты не меняются.'),
    ...tariffs.map((t) => {
      const input = h('input', { type: 'number', min: 0, step: 100, value: t.price, 'aria-label': `Цена: ${t.titleRu}` });
      return card(h('div', { className: 'row' }, h('b', {}, t.titleRu), h('div', { className: 'price' }, input, '₸', action('Сохранить', async () => {
        const price = Number(input.value);
        if (!Number.isInteger(price) || price < 0 || input.value === '') throw { text: 'Введите цену целым числом' };
        await patch(`/admin/tariffs/${t.id}/price`, { price });
      }, { className: 'primary' }))));
    }));
}

const TEXTS = {
  tariffs: { title: 'Билеты и фотоуслуги', name: (t) => t.titleRu, fields: [['title', 'Название'], ['subtitle', 'Подпись'], ['ticketTitle', 'Название в билете']] },
  locations: { title: 'Комнаты', name: (l) => l.titleRu, fields: [['title', 'Название'], ['short', 'Коротко, в списке', 1], ['desc', 'Описание под фото', 1]] },
  exhibits: { title: 'Экспонаты', name: (e, data) => `${data.locations.find((l) => l.id === e.locationId)?.titleRu ?? ''} · ${e.titleRu}`, fields: [['title', 'Название'], ['text', 'Описание', 1]] },
  faq: { title: 'Вопросы и ответы', name: (f) => f.qRu, fields: [['q', 'Вопрос'], ['a', 'Ответ', 1]] },
  rules: { title: 'Правила посещения', name: (r) => r.bodyRu.replaceAll('*', '').slice(0, 60), fields: [['body', 'Текст', 1]] },
};
function textFields(fields, item) {
  const inputs = [];
  const node = h('div', { className: 'grid2' }, ...fields.flatMap(([key, label, long]) => ['Ru', 'Kk'].map((lang) => {
    if (item && item[key + lang] === null) return null;
    const input = h(long ? 'textarea' : 'input', { value: item?.[key + lang] ?? '' });
    inputs.push([key + lang, input]);
    return field(`${label}, ${lang === 'Ru' ? 'русский' : 'казахский'}`, input);
  })));
  const read = () => {
    const values = Object.fromEntries(inputs.map(([key, input]) => [key, input.value.trim()]));
    if (Object.values(values).some((v) => v === '')) throw { text: 'Заполните текст на обоих языках' };
    return values;
  };
  return { node, read };
}
async function textsView(view) {
  const data = await get('/admin/content');
  view.append(heading('Тексты', '**Две звёздочки** делают слово жирным, *одна* — курсивом. Меняйте оба языка.'));
  const legend = textFields([['legend_', 'Легенда на экране «Локации дома»', 1]], { legend_Ru: data.settings.legend_ru, legend_Kk: data.settings.legend_kk });
  view.append(h('h3', {}, 'Легенда'), card(legend.node, h('div', { className: 'actions' }, action('Сохранить', () => {
    const v = legend.read();
    return patch('/admin/settings', { legend_ru: v.legend_Ru, legend_kk: v.legend_Kk });
  }, { className: 'primary' }))));
  for (const [kind, { title, name, fields }] of Object.entries(TEXTS)) {
    view.append(h('h3', {}, title), ...data[kind].map((item) => {
      const form = textFields(fields, item);
      return h('details', {}, h('summary', {}, name(item, data)), h('div', {}, form.node, h('div', { className: 'actions' },
        action('Сохранить', () => patch(`/admin/texts/${kind}/${item.id}`, form.read()), { className: 'primary' }),
        kind === 'faq' ? action('Удалить вопрос', async () => {
          if (!confirm('Удалить этот вопрос?')) return false;
          await remove(`/admin/faq/${item.id}`);
          await open('texts');
        }, { className: 'danger', done: 'Удалено' }) : null)));
    }));
    if (kind === 'faq') {
      const form = textFields(fields);
      view.append(h('details', {}, h('summary', {}, '+ Добавить вопрос'), h('div', {}, form.node, h('div', { className: 'actions' }, action('Добавить', async () => {
        await post('/admin/faq', form.read());
        await open('texts');
      }, { className: 'primary', done: 'Добавлено' })))));
    }
  }
}

async function scheduleView(view) {
  const { settings: s, booked } = await get('/admin/content');
  const closed = new Set(JSON.parse(s.closed_dates ?? '[]').filter((d) => d >= isoDay()));
  const chips = h('div', { className: 'dates' });
  const save = () => patch('/admin/settings', { closed_dates: [...closed].sort() });
  const draw = () => chips.replaceChildren(...(closed.size === 0 ? [muted('Закрытых дней нет')] : [...closed].sort().map((d) =>
    action(`${day(d)} ✕`, async () => { closed.delete(d); await save(); draw(); }, { done: 'День открыт' }))));
  draw();
  const date = h('input', { type: 'date', min: isoDay(), value: isoDay(1) });
  const add = action('Закрыть этот день', async () => {
    if (!date.value) throw { text: 'Выберите дату' };
    const count = booked[date.value] ?? 0;
    if (count > 0 && !confirm(`На ${day(date.value)} уже есть заказы: ${count}. Они останутся активными, предупредите гостей. Закрыть день?`)) return false;
    closed.add(date.value);
    await save();
    draw();
  }, { className: 'primary', done: 'День закрыт' });

  const time = (value) => h('input', { type: 'time', value });
  const parts = (v) => v.split(/\s*[–—-]\s*/);
  const [w1, w2] = parts(s.hours_weekdays).map(time);
  const [e1, e2] = parts(s.hours_weekend).map(time);
  const last = h('input', { type: 'number', min: 0, max: 600, step: 15, value: s.last_entry_min ?? 60 });
  const phone = h('input', { type: 'tel', value: s.phone });
  const whatsapp = h('input', { type: 'tel', value: s.whatsapp ?? s.phone });
  const instagram = h('input', { value: s.instagram });
  const dgis = h('input', { type: 'url', value: s.dgis_url });

  view.append(
    heading('Расписание и контакты'),
    card(h('h3', {}, 'Закрытые дни'), muted('В приложении эти даты нельзя выбрать.'), chips, h('div', { className: 'filters' }, field('Дата', date), add)),
    card(h('h3', {}, 'Время работы'),
      h('div', { className: 'grid2' }, field('Будни: открытие', w1), field('Будни: закрытие', w2), field('Выходные: открытие', e1), field('Выходные: закрытие', e2)),
      field('За сколько минут до закрытия прекращать запись на сегодня', last),
      muted('60 — чтобы гость успел на полный час. После этого времени сегодняшнюю дату выбрать нельзя.'),
      h('div', { className: 'actions' }, action('Сохранить', () => patch('/admin/settings', {
        hours_weekdays: `${w1.value} – ${w2.value}`, hours_weekend: `${e1.value} – ${e2.value}`, last_entry_min: last.value,
      }), { className: 'primary' }))),
    card(h('h3', {}, 'Контакты'),
      h('div', { className: 'grid2' }, field('Телефон', phone), field('WhatsApp', whatsapp), field('Instagram, без @', instagram), field('Ссылка 2ГИС', dgis)),
      h('div', { className: 'actions' }, action('Сохранить', () => patch('/admin/settings', {
        phone: needPhone(phone.value), whatsapp: needPhone(whatsapp.value), instagram: instagram.value.trim().replace(/^@/, ''), dgis_url: dgis.value.trim(),
      }), { className: 'primary' }))),
  );
}

async function passwordsView(view) {
  const q = h('input', { type: 'search', className: 'grow', placeholder: 'Телефон или имя посетителя', 'aria-label': 'Поиск посетителя' });
  const out = h('div');
  const draw = (user) => {
    const result = h('div');
    return card(h('div', { className: 'row' }, h('div', {}, h('b', {}, user.name), muted(user.phoneText)), action('Выдать код', async () => {
      const { code, minutes } = await post(`/admin/visitors/${encodeURIComponent(user.phone)}/reset-code`);
      const text = `Код для нового пароля в приложении «Перевёрнутый дом»: ${code}. Введите его на экране «Забыли пароль». Действует ${minutes} минут.`;
      result.replaceChildren(h('div', { className: 'code' }, code), muted(`Действует ${minutes} минут, один раз.`), h('div', { className: 'actions' },
        h('a', { className: 'button primary', target: '_blank', rel: 'noopener noreferrer', href: `https://wa.me/${user.phone.slice(1)}?text=${encodeURIComponent(text)}` }, 'Отправить в WhatsApp на этот номер')));
    }, { className: 'primary', done: '' })), result);
  };
  const find = async () => {
    const { items } = await get(`/admin/visitors?q=${encodeURIComponent(q.value.trim())}`);
    out.replaceChildren(...(items.length ? items.map(draw) : [muted('Никого не нашлось. Введите не меньше 4 цифр номера или часть имени')]));
  };
  q.addEventListener('keydown', (e) => e.key === 'Enter' && button.click());
  const button = action('Найти', find, { done: '', className: 'primary' });
  view.append(heading('Восстановление пароля', 'Код отправляйте только на номер из аккаунта, кнопкой ниже. Если пишут с другого номера и просят код, это может быть чужой человек.'),
    h('div', { className: 'filters' }, q, button), out);
}

async function staffView(view) {
  const { me, items } = await get('/admin/staff');
  const roleName = { admin: 'Администратор', cashier: 'Кассир' };
  view.append(heading('Сотрудники', 'Кассир только сканирует и принимает оплату. Администратор видит и меняет всё.'), ...items.map((u) => {
    const password = h('input', { type: 'text', autocomplete: 'off', placeholder: 'Новый пароль, от 8 символов', 'aria-label': `Новый пароль: ${u.name}`, className: 'grow' });
    const change = (body) => async () => { await patch(`/admin/staff/${u.id}`, body()); await open('staff'); };
    return card(
      h('div', { className: 'row' }, h('div', {}, h('b', {}, u.name), h('span', { className: `badge ${u.disabled ? '' : 'good'}` }, u.disabled ? 'Отключён' : roleName[u.role]), muted(u.phone)),
        u.id === me ? muted('Это вы') : h('div', { className: 'actions' },
          action(u.role === 'admin' ? 'Сделать кассиром' : 'Сделать администратором', change(() => ({ role: u.role === 'admin' ? 'cashier' : 'admin' }))),
          action(u.disabled ? 'Включить' : 'Отключить', change(() => ({ disabled: !u.disabled })), { className: u.disabled ? '' : 'danger' }))),
      h('div', { className: 'filters actions' }, password, action('Сменить пароль', async () => {
        if (password.value.length < 8) throw { text: 'Пароль — не короче 8 символов' };
        await patch(`/admin/staff/${u.id}`, { password: password.value });
        password.value = '';
      }, { done: 'Пароль изменён' })));
  }));
  const name = h('input');
  const phone = h('input', { type: 'tel', placeholder: '+7 700 000-00-00' });
  const password = h('input', { type: 'text', autocomplete: 'off' });
  const role = h('select', {}, h('option', { value: 'cashier' }, 'Кассир'), h('option', { value: 'admin' }, 'Администратор'));
  view.append(card(h('h3', {}, 'Добавить сотрудника'), h('div', { className: 'grid2' }, field('Имя', name), field('Телефон', phone), field('Пароль, от 8 символов', password), field('Роль', role)),
    h('div', { className: 'actions' }, action('Добавить', async () => {
      if (name.value.trim().length < 2) throw { text: 'Введите имя' };
      if (password.value.length < 8) throw { text: 'Пароль — не короче 8 символов' };
      await post('/admin/staff', { name: name.value, phone: needPhone(phone.value), password: password.value, role: role.value });
      await open('staff');
    }, { className: 'primary', done: 'Сотрудник добавлен' }))));
}

async function reportsView(view) {
  const list = pager((offset) => get(`/admin/reports?offset=${offset}`), (r) => card(
    h('div', { className: 'row' }, h('b', {}, r.title), h('span', { className: 'muted' }, moment(r.createdAt))),
    h('div', { className: 'text' }, r.body),
    muted(r.name ? `${r.name} · ${r.phone}` : 'Гость, без аккаунта'),
    muted(Object.entries(r.meta).map(([key, value]) => `${key}: ${value}`).join(' · '))), 'Сообщений пока нет');
  view.append(heading('Сообщения об ошибках', 'Приходят из приложения: Профиль → Написать об ошибке.'), list.node);
  await list.reload();
}

async function noticesView(view) {
  const box = h('div');
  const draw = (s) => {
    if (s.bot === null) {
      const token = h('input', { autocomplete: 'off', placeholder: '1234567890:AAH…' });
      box.replaceChildren(card(h('h3', {}, 'Telegram-бот'),
        muted('Нужен, чтобы посетители сами получали код для нового пароля, а вам приходили заказы и сообщения об ошибках.'),
        h('ol', {}, h('li', {}, 'Откройте в Telegram официального бота @BotFather и отправьте /newbot.'), h('li', {}, 'Придумайте название и имя, которое заканчивается на bot.'), h('li', {}, 'Скопируйте длинный ключ из ответа и вставьте сюда. Никому его не показывайте.')),
        field('Ключ бота', token), h('div', { className: 'actions' }, action('Подключить', async () => draw(await post('/admin/telegram', { token: token.value.trim() })), { className: 'primary', done: 'Бот подключён' }))));
      return;
    }
    box.replaceChildren(card(
      h('div', { className: 'row' }, h('h3', {}, `Telegram-бот @${s.bot}`), action('Отключить бота', async () => {
        if (!confirm('Отключить бота? Коды и уведомления перестанут приходить.')) return false;
        draw(await remove('/admin/telegram'));
      }, { className: 'danger', done: 'Отключён' })),
      s.problem ? h('p', { className: 'error' }, s.problem) : muted('Работает'),
      h('h3', {}, 'Кому приходят уведомления'),
      ...(s.chats.length ? s.chats.map((c) => h('div', { className: 'row' }, c.name, action('Убрать', async () => draw(await remove(`/admin/telegram/chats/${c.id}`)), { done: 'Убран' }))) : [muted('Пока никому. Нажмите кнопку ниже, в Telegram нажмите «Старт» и обновите список.')]),
      h('div', { className: 'actions' }, h('a', { className: 'button primary', href: s.link, target: '_blank', rel: 'noopener noreferrer' }, 'Подключить мой Telegram'), action('Обновить список', async () => draw(await get('/admin/telegram')), { done: '' })),
      muted('Ссылка одноразовая. Не пересылайте её посторонним: кто её откроет, тот будет получать уведомления.')));
  };
  draw(await get('/admin/telegram'));

  const { phones, staff } = await get('/admin/broadcast');
  const title = h('input', { maxLength: 60 });
  const body = h('textarea', { maxLength: 180 });
  view.append(heading('Уведомления'), box, card(h('h3', {}, 'Рассылка посетителям'),
    muted(`Уведомление придёт на телефоны тех, кто разрешил. Телефонов посетителей: ${phones}. Телефонов сотрудников: ${staff}, им приходят новые заказы, а рассылка нет.`),
    field('Заголовок', title), field('Текст, до 180 символов', body),
    h('div', { className: 'actions' }, action('Отправить всем', async () => {
      if (title.value.trim().length < 3 || body.value.trim().length < 3) throw { text: 'Заполните заголовок и текст' };
      if (!confirm(`Отправить уведомление? Телефонов: ${phones}. Отменить отправку нельзя.`)) return false;
      const sent = await post('/admin/broadcast', { title: title.value, body: body.value });
      title.value = body.value = '';
      if (sent.error) throw { text: `Expo не принял часть уведомлений: ${sent.error}` };
      toast(`Отправлено. Телефонов: ${sent.phones}`);
    }, { className: 'primary', done: '' }))));
}

async function backupsView(view) {
  const { dir, items } = await get('/admin/backups');
  if (dir === null) {
    view.append(heading('Копии базы', 'На этом сервере копии делает отдельная программа. Смотрите deploy/DEPLOY.md.'));
    return;
  }
  view.append(heading('Копии базы', 'Создаются сами раз в сутки, хранятся 30 последних. Папка лежит отдельно от проекта.'),
    card(h('b', {}, 'Папка на компьютере'), h('div', { className: 'text' }, dir), muted('В копиях личные данные гостей и секретные ключи. Не выкладывайте их в открытый доступ.'),
      h('div', { className: 'actions' }, action('Сделать копию сейчас', async () => { await post('/admin/backups'); await open('backups'); }, { className: 'primary', done: 'Копия готова' }))),
    card(h('h3', {}, `Копий: ${items.length}`), ...items.map((name) => {
      const [, y, m, d, hh, mm] = /(\d+)-(\d+)-(\d+)_(\d+)-(\d+)/.exec(name);
      return h('div', {}, `${d}.${m}.${y}, ${hh}:${mm} `, h('span', { className: 'muted' }, name));
    })));
}

const VIEWS = {
  orders: ['Заказы', ordersView], stats: ['Статистика', statsView], prices: ['Цены', pricesView], texts: ['Тексты', textsView],
  schedule: ['Расписание', scheduleView], passwords: ['Пароли гостей', passwordsView], staff: ['Сотрудники', staffView],
  reports: ['Сообщения', reportsView], notices: ['Уведомления', noticesView], backups: ['Копии базы', backupsView],
};
let current = 'orders';
let opening = 0;
async function open(name) {
  const mine = ++opening;
  current = name;
  for (const button of $('nav').children) button.toggleAttribute('aria-current', button.dataset.view === name);
  const box = h('div');
  $('view').replaceChildren(muted('Загрузка…'));
  try {
    await VIEWS[name][1](box);
  } catch (error) {
    if (error === LOGGED_OUT) return;
    box.append(h('p', { className: 'error' }, error.text ?? 'Не получилось загрузить'));
  }
  if (mine === opening) $('view').replaceChildren(box);
}

function start() {
  $('login').hidden = session !== null;
  $('app').hidden = session === null;
  if (session === null) {
    $('view').replaceChildren();
    return;
  }
  $('who').textContent = session.name ?? '';
  open(current);
}
$('nav').append(...Object.entries(VIEWS).map(([name, [label]]) => h('button', { type: 'button', 'data-view': name, onclick: () => open(name) }, label)));
$('exit').addEventListener('click', async () => {
  await raw('POST', '/auth/logout', { refreshToken: session.refresh }, true).catch(() => null);
  keep(null);
  current = 'orders';
  start();
});
$('loginForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.target.querySelector('button');
  button.disabled = true;
  $('loginError').textContent = '';
  try {
    const s = await (await raw('POST', '/auth/login', { phone: needPhone($('loginPhone').value), password: $('loginPassword').value })).json();
    if (s.user.role !== 'admin') throw { text: 'Сюда входит только администратор' };
    keep({ access: s.accessToken, refresh: s.refreshToken, name: s.user.name });
    event.target.reset();
    start();
  } catch (error) {
    $('loginError').textContent = error.text ?? 'Не получилось войти';
  }
  button.disabled = false;
});
start();
