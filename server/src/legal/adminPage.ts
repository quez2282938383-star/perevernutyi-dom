import { page } from './pages';

const STYLE = `
  main { max-width: 1080px; }
  [hidden] { display:none !important; }
  .login { max-width: 420px; margin: 24px auto 0; }
  .top { display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; }
  .top h1 { margin:0; }
  .tabs { display:flex; gap:8px; flex-wrap:wrap; margin:20px 0; }
  .tabs button, .plain { width:auto; margin:0; padding:12px 18px; background:var(--card); color:var(--text); border:1px solid var(--border); font-size:14px; text-transform:none; }
  .tabs button[aria-selected=true] { background:var(--brass); color:#231917; }
  .stats { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:10px; margin-bottom:16px; }
  .stat { background:var(--card); border:1px solid var(--border); border-radius:14px; padding:14px 16px; }
  .stat b { display:block; font-size:24px; line-height:1.3; color:var(--brass); }
  .stat span { color:var(--muted); font-size:13px; }
  .filters { display:flex; gap:10px; flex-wrap:wrap; margin-bottom:14px; }
  .filters input, .filters select { padding:12px 14px; border-radius:12px; border:1px solid var(--border); background:var(--card); color:var(--text); font:15px inherit; font-family:inherit; }
  .filters input { flex:1; min-width:220px; }
  .item { background:var(--card); border:1px solid var(--border); border-radius:14px; padding:14px 16px; margin-bottom:10px; overflow-wrap:anywhere; }
  .row { display:flex; justify-content:space-between; gap:6px 16px; flex-wrap:wrap; }
  .muted { color:var(--muted); font-size:14px; }
  .sum { color:var(--brass); font-weight:700; }
  .badge { display:inline-block; border-radius:8px; padding:2px 9px; font-size:12px; font-weight:700; margin-left:8px; background:var(--border); }
  .badge.active { background:var(--brass); color:#231917; }
  .text { white-space:pre-wrap; margin:8px 0; }
  .error { color:#F05A4F; font-weight:600; margin-top:12px; }
`;

/**
 * Страница администратора: заказы и сообщения об ошибках, только просмотр.
 * Всё содержимое вставляется через textContent: тексты сообщений присылают посторонние люди.
 */
export function adminPage(): string {
  const body = `
    <section id="login" class="login" hidden>
      <h1>Администратор</h1>
      <p class="sub">Вход с номером и паролем кассира</p>
      <form id="form" class="card" novalidate>
        <label for="phone">Номер телефона</label>
        <input id="phone" type="tel" autocomplete="username" placeholder="+7 700 000-00-00">
        <label for="password">Пароль</label>
        <input id="password" type="password" autocomplete="current-password">
        <button id="enter" type="submit">Войти</button>
        <div id="loginError" class="error" role="alert"></div>
      </form>
    </section>
    <section id="app" hidden>
      <header class="top"><h1>Перевёрнутый дом</h1><button id="exit" class="plain" type="button">Выйти</button></header>
      <div class="tabs" role="tablist">
        <button type="button" role="tab" data-tab="orders">Заказы</button>
        <button type="button" role="tab" data-tab="reports">Сообщения об ошибках</button>
      </div>
      <div id="orderTools">
        <div class="stats" id="stats"></div>
        <div class="filters">
          <input id="q" type="search" aria-label="Поиск" placeholder="Номер заказа, код, телефон или имя">
          <select id="status" aria-label="Статус билета">
            <option value="">Все билеты</option>
            <option value="active">Активные</option>
            <option value="used">Использованные</option>
            <option value="expired">Истёкшие</option>
            <option value="cancelled">Аннулированные</option>
          </select>
        </div>
      </div>
      <div id="list" aria-live="polite"></div>
      <div id="listError" class="error" role="alert"></div>
      <button id="more" class="plain" type="button" hidden>Показать ещё</button>
    </section>`;
  const script = `
    const $ = (id) => document.getElementById(id);
    const API = '/api/v1';
    const STATUS = { active: 'Активен', used: 'Использован', expired: 'Истёк', cancelled: 'Аннулирован' };
    const store = { get: () => { try { return JSON.parse(sessionStorage.getItem('pd.admin')); } catch { return null; } },
      set: (v) => { try { v ? sessionStorage.setItem('pd.admin', JSON.stringify(v)) : sessionStorage.removeItem('pd.admin'); } catch {} } };
    let tokens = store.get(), tab = 'orders', offset = 0, turn = 0;
    const keep = (v) => { tokens = v; store.set(v); };
    const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
    const money = (v) => String(v).replace(/\\B(?=(\\d{3})+(?!\\d))/g, '\\u00A0') + '\\u00A0₸';
    const day = (v) => v.split('-').reverse().join('.');
    const time = (v) => new Date(v).toLocaleString('ru-RU', { timeZone: 'Asia/Aqtau', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

    async function send(method, path, body, auth) {
      let res;
      try {
        res = await fetch(API + path, { method, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(auth ? { Authorization: 'Bearer ' + tokens.access } : {}) }, body: body ? JSON.stringify(body) : undefined });
      } catch { throw { text: 'Нет связи с сервером' }; }
      if (res.status === 204) return null;
      const data = await res.json().catch(() => null);
      if (!res.ok) throw { status: res.status, text: data?.error?.message?.ru || 'Сервер не отвечает' };
      return data;
    }
    async function get(path) {
      try { return await send('GET', path, null, true); }
      catch (e) {
        if (e.status !== 401) throw e;
        const s = await send('POST', '/auth/refresh', { refreshToken: tokens.refresh });
        keep({ access: s.accessToken, refresh: s.refreshToken });
        return send('GET', path, null, true);
      }
    }
    function show() {
      $('login').hidden = !!tokens; $('app').hidden = !tokens;
      if (tokens) open(tab);
    }
    function open(next) {
      tab = next;
      document.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
      $('orderTools').hidden = tab !== 'orders';
      load(true);
    }
    function orderCard(o) {
      const n = el('div', 'item'), a = el('div', 'row'), left = el('div');
      left.append(el('b', '', '#' + o.number + '-АКТ'), el('span', 'badge ' + o.status, STATUS[o.status]));
      a.append(left, el('span', 'sum', money(o.totalKzt)));
      const b = el('div', 'row muted');
      b.append(el('span', '', o.name + ' · ' + o.phoneMasked), el('span', '', 'Визит: ' + day(o.visitDate) + ' · код ' + o.code.slice(0, 3) + ' ' + o.code.slice(3)));
      const c = el('div', 'text', o.items.map((i) => i.title + ' × ' + i.qty).join(' • '));
      const d = el('div', 'row muted');
      d.append(el('span', '', 'Оформлен ' + time(o.createdAt) + ' · ' + o.paymentTitle), el('span', '', o.redeemedAt ? 'Вход: ' + time(o.redeemedAt) + (o.redeemedBy ? ' · ' + o.redeemedBy : '') : ''));
      n.append(a, b, c, d); return n;
    }
    function reportCard(r) {
      const n = el('div', 'item'), a = el('div', 'row');
      a.append(el('b', '', r.title), el('span', 'muted', time(r.createdAt)));
      n.append(a, el('div', 'text', r.body), el('div', 'muted', r.name ? r.name + ' · ' + r.phone : 'Гость, без аккаунта'));
      const meta = Object.entries(r.meta).map(([k, v]) => k + ': ' + v).join(' · ');
      if (meta) n.append(el('div', 'muted', meta));
      return n;
    }
    async function load(fresh) {
      const mine = ++turn;
      if (fresh) offset = 0;
      $('listError').textContent = ''; $('more').disabled = true;
      try {
        const p = new URLSearchParams({ offset: String(offset) });
        if (tab === 'orders') { if ($('q').value.trim()) p.set('q', $('q').value.trim()); if ($('status').value) p.set('status', $('status').value); }
        const data = await get('/admin/' + tab + '?' + p);
        if (mine !== turn) return;
        if (fresh) $('list').replaceChildren();
        $('list').append(...data.items.map(tab === 'orders' ? orderCard : reportCard));
        offset += data.items.length;
        if (!offset) $('list').append(el('p', 'muted', tab === 'orders' ? 'Заказов не найдено' : 'Сообщений пока нет'));
        $('more').hidden = !data.more; $('more').disabled = false;
        if (data.today) $('stats').replaceChildren(...[[data.today.orders, 'заказов на сегодня'], [data.today.used, 'уже вошли'], [money(data.today.totalKzt), 'сумма заказов на сегодня']].map(([v, t]) => { const n = el('div', 'stat'); n.append(el('b', '', String(v)), el('span', '', t)); return n; }));
      } catch (e) {
        if (mine !== turn) return;
        if (e.status === 401 || e.status === 403) { keep(null); $('list').replaceChildren(); show(); return; }
        $('more').disabled = false;
        $('listError').textContent = e.text || 'Не получилось загрузить';
      }
    }
    $('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      let d = $('phone').value.replace(/\\D/g, '');
      if (d.length === 11 && d[0] === '8') d = '7' + d.slice(1);
      if (d.length === 10) d = '7' + d;
      if (d.length !== 11 || d[0] !== '7') { $('loginError').textContent = 'Введите номер в формате +7 700 000-00-00'; return; }
      $('enter').disabled = true; $('loginError').textContent = '';
      try {
        const s = await send('POST', '/auth/login', { phone: '+' + d, password: $('password').value });
        if (s.user.role !== 'cashier') throw { text: 'Этот аккаунт — не кассир' };
        keep({ access: s.accessToken, refresh: s.refreshToken });
        $('form').reset(); show();
      } catch (e2) { $('loginError').textContent = e2.text || 'Не получилось войти'; }
      $('enter').disabled = false;
    });
    $('exit').addEventListener('click', async () => {
      await send('POST', '/auth/logout', { refreshToken: tokens.refresh }, true).catch(() => null);
      turn++; keep(null); $('list').replaceChildren(); $('stats').replaceChildren(); show();
    });
    document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { $('list').replaceChildren(); open(b.dataset.tab); }));
    let timer; $('q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => load(true), 300); });
    $('status').addEventListener('change', () => load(true));
    $('more').addEventListener('click', () => load(false));
    show();`;
  return page('ru', 'Администратор — Перевёрнутый дом', body, script, { style: STYLE, index: false });
}
