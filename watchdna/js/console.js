/* The admin console recreation. Edits go through a pretend request that checks the role
   first, the way a role check in the API would, then land in the shared store. */
(function () {
  'use strict';

  const { BRANDS, store } = window.WD;
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // Which role may do what. The page enforces it the way the server would: on the request, not in the UI.
  const CAN = { admin: ['write', 'remove'], editor: ['write'], viewer: [] };
  const PERM = {
    admin: 'Admin may edit and remove records.',
    editor: 'Editor may edit records, not remove them.',
    viewer: 'Viewer is read only. Try saving anyway: the request carries the role, and the server answers 403.'
  };

  function initConsole() {
    const root = $('#adm');
    if (!root) return;
    let role = 'editor', current = 6;
    const rows = $('#admRows'), form = $('#admEdit'), brandsEl = $('#admBrands'), live = $('#admLive');
    const perm = $('#admPerm'), log = $('#admReq'), token = $('#admToken'), removeBtn = $('#admRemove');

    brandsEl.innerHTML = BRANDS.map((b) => `<label class="tick"><input type="checkbox" value="${b}"><span>${b}</span></label>`).join('');

    function status(d) { return d.removed ? 'Removed' : d.live ? 'Live' : 'Hidden'; }
    function renderRows() {
      rows.innerHTML = store.dealers.map((d) => `<tr class="${d.id === current ? 'on' : ''}${d.removed ? ' gone' : ''}">
        <th scope="row"><button type="button" data-id="${d.id}" aria-pressed="${d.id === current}">${esc(d.name)}</button></th>
        <td>${esc(d.city)}</td>
        <td class="c-brands">${d.brands.map(esc).join(', ')}</td>
        <td><span class="st st-${status(d).toLowerCase()}">${status(d)}</span></td></tr>`).join('');
    }

    function renderForm() {
      const d = store.get(current);
      $('#admName').textContent = d.name;
      $('#admCity').textContent = `${d.addr}, ${d.city}`;
      brandsEl.querySelectorAll('input').forEach((i) => { i.checked = d.brands.includes(i.value); i.disabled = !!d.removed; });
      live.checked = d.live; live.disabled = !!d.removed;
      $('#admSave').disabled = !!d.removed;
      removeBtn.textContent = d.removed ? 'Restore' : 'Remove';
    }

    function renderRole() {
      root.querySelectorAll('[data-role]').forEach((b) => { const on = b.dataset.role === role; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; });
      token.textContent = `{ "sub": "sample-user", "role": "${role}" }`;
      perm.textContent = PERM[role];
      perm.className = 'adm-perm';
    }

    function request(method, path, need, apply) {
      const ok = need === 'read' || CAN[role].includes(need);
      const code = ok ? (method === 'DELETE' ? 204 : 200) : 403;
      const li = document.createElement('li');
      li.className = ok ? 'ok' : 'no';
      li.innerHTML = `<b>${method}</b><span>${esc(path)}</span><em>${code}${ok ? '' : ' Forbidden'}</em><small>${role}</small>`;
      log.prepend(li);
      while (log.children.length > 4) log.lastChild.remove();
      if (ok && apply) apply();
      return ok;
    }

    rows.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-id]');
      if (!b) return;
      current = +b.dataset.id;
      renderRows(); renderForm(); renderRole();
      request('GET', `/api/dealers/${current}`, 'read');
    });

    root.querySelector('.seg').addEventListener('click', (e) => {
      const b = e.target.closest('[data-role]');
      if (!b) return;
      role = b.dataset.role;
      renderRole();
    });
    // Arrow keys move between roles, as in any radio group.
    root.querySelector('.seg').addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const order = Object.keys(CAN), i = order.indexOf(role) + (e.key === 'ArrowRight' ? 1 : -1);
      role = order[(i + order.length) % order.length];
      renderRole();
      root.querySelector(`[data-role="${role}"]`).focus();
      e.preventDefault();
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const brands = Array.from(brandsEl.querySelectorAll('input:checked')).map((i) => i.value);
      const ok = request('PATCH', `/api/dealers/${current}`, 'write', () => store.update(current, { brands, live: live.checked }));
      perm.textContent = ok ? 'Saved. The locator above has the change.' : '403 Forbidden. The role in the token cannot write, so nothing changed.';
      perm.className = 'adm-perm ' + (ok ? 'is-ok' : 'is-no');
      if (!ok) { renderForm(); form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake'); }
    });

    removeBtn.addEventListener('click', () => {
      const d = store.get(current), restoring = !!d.removed;
      const ok = restoring
        ? request('PATCH', `/api/dealers/${current}`, 'remove', () => store.update(current, { removed: false, live: true }))
        : request('DELETE', `/api/dealers/${current}`, 'remove', () => store.update(current, { removed: true, live: false }));
      perm.textContent = ok ? (restoring ? 'Restored, and back on the map.' : 'Removed. It is gone from the map too.') : `403 Forbidden. Only an admin may ${restoring ? 'restore' : 'remove'} a record.`;
      perm.className = 'adm-perm ' + (ok ? 'is-ok' : 'is-no');
    });

    store.subscribe(() => { renderRows(); renderForm(); });

    renderRows(); renderForm(); renderRole();
    request('GET', '/api/dealers', 'read');
  }

  window.WD.initConsole = initConsole;
})();
