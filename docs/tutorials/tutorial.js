/* Shared script of the tutorials: figures with call-outs, table of contents, folios, shortcut tables, layout checks. */
;(function () {
  const errors = []
  const SHOTS = window.SHOTS || {}
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

  function buildFigures() {
    document.querySelectorAll('figure.shot[data-shot]').forEach((fig) => {
      const name = fig.dataset.shot
      const meta = SHOTS[name]
      if (!meta) {
        errors.push('brak zrzutu: ' + name)
        return
      }
      const frame = document.createElement('span')
      frame.className = 'frame'
      const img = document.createElement('img')
      img.src = 'img/' + meta.file
      img.alt = fig.dataset.alt || name
      img.width = meta.width
      img.height = meta.height
      frame.appendChild(img)
      for (const c of fig.hasAttribute('data-plain') ? [] : meta.callouts) {
        const co = document.createElement('span')
        co.className = 'co'
        co.style.left = c.x * 100 + '%'
        co.style.top = c.y * 100 + '%'
        co.style.width = c.w * 100 + '%'
        co.style.height = c.h * 100 + '%'
        const b = document.createElement('span')
        b.className = 'b'
        b.textContent = String(c.n)
        co.appendChild(b)
        frame.appendChild(co)
      }
      fig.insertBefore(frame, fig.firstChild)
      if (fig.dataset.class) fig.className += ' ' + fig.dataset.class
      // the legend that follows (or is linked with data-legend) must have one item per call-out
      if (fig.hasAttribute('data-plain')) return
      const legend = fig.dataset.legend ? document.getElementById(fig.dataset.legend) : null
      if (legend) {
        const items = legend.querySelectorAll(':scope > li').length
        if (items !== meta.callouts.length) errors.push(name + ': legenda ma ' + items + ' pozycji, zrzut ' + meta.callouts.length + ' oznaczeń')
      } else if (meta.callouts.length > 0 && !fig.hasAttribute('data-nolegend')) {
        errors.push(name + ': brak legendy (data-legend) dla ' + meta.callouts.length + ' oznaczeń')
      }
    })
  }

  function buildShortcuts() {
    const data = window.SHORTCUTS
    document.querySelectorAll('[data-shortcuts]').forEach((el) => {
      if (!data) {
        errors.push('brak danych skrótów')
        return
      }
      const groups = el.dataset.shortcuts.split(',').map((s) => s.trim())
      let html = '<table><thead><tr><th>Skrót</th><th>Działanie</th></tr></thead><tbody>'
      for (const group of groups) {
        const defs = data.defs.filter((d) => d.group === group)
        if (defs.length === 0) {
          errors.push('brak grupy skrótów: ' + group)
          continue
        }
        html += '<tr><th colspan="2">' + esc(group) + '</th></tr>'
        for (const d of defs) {
          const keys = d.combos.map((c) => '<kbd>' + esc(c) + '</kbd>').join(' lub ')
          html += '<tr><td class="keys">' + keys + '</td><td>' + esc(d.description) + (d.scope === 'net' ? ' <span class="small">(widok Sieci)</span>' : '') + '</td></tr>'
        }
      }
      html += '</tbody></table>'
      el.innerHTML = html
    })
    document.querySelectorAll('[data-gestures]').forEach((el) => {
      if (!data) return
      let html = '<table><thead><tr><th>Modyfikator lub gest</th><th>Działanie</th></tr></thead><tbody>'
      for (const g of data.gestures) {
        html += '<tr><td>' + esc(g.trigger) + '</td><td>' + esc(g.description) + '</td></tr>'
      }
      html += '</tbody></table>'
      el.innerHTML = html
    })
  }

  function pageIndex(el) {
    const pages = Array.from(document.querySelectorAll('.page'))
    const page = el.closest('.page')
    return pages.indexOf(page) + 1
  }

  function buildToc() {
    const toc = document.querySelector('nav.toc')
    if (!toc) return
    const heads = document.querySelectorAll('.page h2[id]:not(.cont), .page h2.cont[data-toc], .page h3[data-toc]')
    const seen = new Set()
    heads.forEach((h) => {
      const isH2 = h.tagName === 'H2' && !h.classList.contains('cont')
      const a = document.createElement('a')
      a.href = '#' + h.id
      a.className = isH2 ? 'l1' : 'l2'
      const num = h.querySelector('.num')
      const title = (h.dataset.toc || h.textContent.replace(num ? num.textContent : '', '')).trim()
      if (seen.has(h.id)) return
      seen.add(h.id)
      a.innerHTML =
        (isH2 && num ? '<span class="n">' + esc(num.textContent) + '</span>' : '') +
        '<span class="t">' +
        esc(title) +
        '</span><span class="dots"></span><span class="p">' +
        pageIndex(h) +
        '</span>'
      toc.appendChild(a)
    })
  }

  function buildFolios() {
    const title = document.body.dataset.title || ''
    const pages = document.querySelectorAll('.page')
    pages.forEach((page, i) => {
      if (page.classList.contains('cover')) return
      const f = document.createElement('div')
      f.className = 'folio'
      f.innerHTML = '<span>' + esc(title) + '</span><span class="n">' + (i + 1) + '</span>'
      page.appendChild(f)
    })
  }

  function checkOverflow() {
    document.querySelectorAll('.page').forEach((page, i) => {
      const body = page.querySelector('.body')
      if (!body) return
      const over = body.scrollHeight - body.clientHeight
      // the bottom padding of .body is allowed to be eaten, the folio line must stay clear
      const folioTop = page.getBoundingClientRect().bottom - 13 * 3.78
      const last = body.lastElementChild
      const bottom = last ? last.getBoundingClientRect().bottom : 0
      if (over > 1 || bottom > folioTop) errors.push('strona ' + (i + 1) + ' jest przepełniona (' + Math.round(Math.max(over, bottom - folioTop)) + ' px)')
    })
  }

  async function run() {
    try {
      buildShortcuts()
      buildFigures()
      await document.fonts.ready
      await Promise.all(Array.from(document.images).map((img) => (img.complete ? Promise.resolve() : img.decode().catch(() => errors.push('obraz nie wczytał się: ' + img.src)))))
      buildFolios()
      buildToc()
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      checkOverflow()
    } catch (e) {
      errors.push(String(e && e.stack ? e.stack : e))
    }
    window.__TUTORIAL__ = { errors, pages: document.querySelectorAll('.page').length, ready: true }
  }
  run()
})()
