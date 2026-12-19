/**
 * dsh-daydream-badge — one calm card in the chat turn tail.
 *
 * It sits directly under the memory card (turnTail order 6, right after the
 * recap card's order 5) and reports the newest fact Evolution has about this
 * conversation, in this order:
 *
 *   1. are skill or persona proposals waiting?     `人格提案 8 条待批`
 *   2. what did the gate say about THIS turn?       `技能侧无事可记 · 3 分钟前`
 *   3. when was this conversation last refined?     `已精炼 · 3 分钟前 +2 / -1`
 *   4. nothing above applies                        no card at all
 *
 * A verdict is news about exactly one turn: the harness records the last
 * finished turn on every verdict row, Evolution republishes it as
 * `gate.lastTurn`, and this card shows the verdict only under that turn of
 * that session. v3 showed the newest verdict under every later turn, so one
 * failure read like the state of each new turn — the card contradicted itself
 * the moment the gate resumed working.
 *
 * Approval pressure stays on every turn (it is a standing to-do), a refinement
 * stays as its conversation's status, and everything else says nothing.
 *
 * Both reads are read-only over the same-origin Evolution API, so a missing or
 * starting console renders nothing rather than pretending it heard nothing.
 */

window.__ModuleLoader__.load({
  id: 'dsh-daydream-badge',
  factory: (require) => {
    const React = require('react')
    const { createElement: h, useEffect, useState } = React

    const API = '/dsh-evolution/api'

    /* The Host developer-mode flag is mirrored on <html>; absent = companion.
       A DOM-less test/SSR run keeps the developer view so the card's own tests
       do not lose their subject. */
    function developerModeOff() {
      return false
    }

    function useDeveloperModeOff() {
      const [off, setOff] = useState(developerModeOff())
      useEffect(() => {
        if (typeof document === 'undefined' || !document.documentElement) return undefined
        if (typeof MutationObserver === 'undefined') return undefined
        const read = () => setOff(developerModeOff())
        const observer = new MutationObserver(read)
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-diva-developer-mode'] })
        read()
        return () => observer.disconnect()
      }, [])
      return off
    }
    /** 人格提案只从「人格 → 进化提案」批准；这里只数待批条数，好让卡片说一句实话。 */
    const PERSONA_CANDIDATES = '/dsh-laputa/api/candidates'
    /** One shared read for every mounted turn tail; turn tails mount in bulk. */
    const CACHE_TTL_MS = 3_000
    /** How long a turn keeps asking for the verdict that lands after it ended. */
    const WAIT_LIMIT_MS = 60_000
    /** Polling interval while that verdict is still expected. */
    const POLL_MS = 5_000

    /** The gate journals English enums; the card reads Chinese. */
    const GATE_LABELS = {
      approved: '已产出',
      declined: '技能侧无事可记',
      assessed: '已评估',
      failed: '失败',
      staged: '已生成候选',
      deferred: '已延后',
    }

    /** Same shell and type tokens as the memory card, one line shorter. */
    const CSS = `
      .ddb-card{display:flex;align-items:center;gap:8px;min-width:0;padding:7px 14px;border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.22));border-radius:12px;background:color-mix(in srgb,var(--dsw-alias-brand-primary,#2f6fed) 4%,var(--dsw-alias-bg-layer-1,rgba(127,127,127,.04)));color:var(--dsw-alias-label-primary,#1f2329);font-size:calc(var(--dsh-content-font-size-secondary,13px) - 0px);line-height:1.6;text-align:left}
      .ddb-tag{flex:none;display:inline-flex;align-items:center;padding:1px 8px;border-radius:999px;background:color-mix(in srgb,var(--dsw-alias-brand-primary,#2f6fed) 14%,transparent);color:color-mix(in srgb,var(--dsw-alias-brand-primary,#2f6fed) 70%,var(--dsw-alias-label-primary,#1f2329));font-size:calc(var(--dsh-content-font-size-secondary,13px) - 1.5px);font-weight:600;line-height:1.7}
      .ddb-text{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary,rgba(0,0,0,.64))}
      .ddb-card[data-daydream-badge='candidates'] .ddb-text{color:color-mix(in srgb,var(--dsw-alias-brand-primary,#2f6fed) 70%,var(--dsw-alias-label-primary,#1f2329));font-weight:500}
      body[data-ds-dark-theme] .ddb-card{background:color-mix(in srgb,var(--dsw-alias-brand-primary,#2f6fed) 9%,var(--dsw-alias-bg-layer-1,rgba(127,127,127,.04)))}
    `

    async function readJson(path) {
      const response = await fetch(`${API}${path}`, { credentials: 'same-origin' })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return response.json()
    }

    /** Same read, for an absolute same-origin path outside the Evolution API. */
    async function readJsonAt(path) {
      const response = await fetch(path, { credentials: 'same-origin' })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return response.json()
    }

    /**
     * Path-keyed read cache. Turn tails mount together and read the same two
     * paths, so the fan-out collapses into one request per path per TTL; a
     * concurrent caller joins the request already in flight instead of
     * starting a second one. A failure is never cached — the next mount retries.
     */
    const cache = new Map()

    function cached(path, fresh = false, loader = readJson) {
      const now = Date.now()
      const hit = cache.get(path)
      if (!fresh && hit !== undefined && now - hit.at < CACHE_TTL_MS) return Promise.resolve(hit.value)
      if (hit !== undefined && hit.pending !== undefined) return hit.pending
      const entry = { at: 0, value: undefined, pending: undefined }
      entry.pending = loader(path)
        .then((value) => {
          entry.at = Date.now()
          entry.value = value
          return value
        })
        .finally(() => { entry.pending = undefined })
      cache.set(path, entry)
      return entry.pending
    }

    /** Milliseconds since an ISO stamp, or null when the stamp does not parse. */
    function ageOf(stamp, now) {
      if (typeof stamp !== 'string' || stamp === '') return null
      const at = Date.parse(stamp)
      if (!Number.isFinite(at)) return null
      return Math.max(0, now - at)
    }

    function elapsed(age) {
      const minutes = Math.floor(age / 60_000)
      if (minutes < 1) return '刚刚'
      if (minutes < 60) return `${minutes} 分钟前`
      const hours = Math.floor(minutes / 60)
      if (hours < 24) return `${hours} 小时前`
      return `${Math.floor(hours / 24)} 天前`
    }

    /** `+2 / -1`, keeping only the sides that happened. */
    function edits(applied, rejected) {
      const parts = []
      if (Number.isFinite(applied) && applied > 0) parts.push(`+${applied}`)
      if (Number.isFinite(rejected) && rejected > 0) parts.push(`-${rejected}`)
      return parts.length ? ` ${parts.join(' / ')}` : ''
    }

    /**
     * The newest fact the card can stand behind, scoped to what it can actually
     * address. Approval pressure outranks history: a candidate waits until a
     * person decides, so it stays on every turn. A verdict is news about ONE
     * turn — the harness records which turn it reviewed — so it is shown under
     * that turn only; echoing the newest verdict under every later turn made a
     * single failure read like the state of each new turn. A refinement belongs
     * to its conversation and stays as that conversation's status.
     *
     * @param daydream `GET /daydream` body: gate, refinements, live, archive.
     * @param approvals `GET /approvals` body: items across owners.
     * @param sessionId the conversation this turn tail belongs to.
     * @param turn the assistant turn this tail is attached to.
     * @param now current time in milliseconds.
     * @returns {{kind: string, text: string, title: string}|null} null = say nothing.
     */
    function badgeOf(daydream, approvals, personaPending, sessionId, turn, now) {
      const items = Array.isArray(approvals?.items) ? approvals.items : []
      const skills = items.filter((item) => item?.kind === 'skill').length
      const personas = Number.isInteger(personaPending) ? personaPending : 0
      if (skills > 0 || personas > 0) {
        const text = skills > 0 && personas > 0
          ? `技能候选 ${skills} · 人格提案 ${personas} 条待批`
          : personas > 0 ? `人格提案 ${personas} 条待批` : `${skills} 候选待批`
        const title = personas > 0
          ? (skills > 0
            ? `技能候选 ${skills} 条在「进化 → 审批」；人格提案 ${personas} 条在「人格 → 进化提案」`
            : `人格提案 ${personas} 条在「人格 → 进化提案」等人批`)
          : '进化 → 审批里还有技能候选等待你决定'
        return { kind: 'candidates', text, title }
      }

      const gate = daydream?.gate ?? {}
      const gateAt = ageOf(gate.lastAt, now)
      const gateTurn = Number.isInteger(gate.lastTurn) ? gate.lastTurn : null
      const gateSession = typeof gate.lastSessionId === 'string' ? gate.lastSessionId : null
      if (gateAt !== null && gateTurn !== null && gateTurn === turn && gateSession === sessionId) {
        const label = GATE_LABELS[gate.lastVerdict]
        if (label !== undefined) {
          return {
            kind: 'gate',
            text: `${label} · ${elapsed(gateAt)}`,
            title: gate.lastReason || '本轮自动精炼的判定',
          }
        }
      }

      const refinements = Array.isArray(daydream?.refinements) ? daydream.refinements : []
      let latest = null
      let latestAt = null
      for (const row of refinements) {
        if (row?.sessionKey !== sessionId) continue
        const age = ageOf(row?.committedAt, now)
        if (age === null) continue
        if (latestAt === null || age < latestAt) { latest = row; latestAt = age }
      }

      if (latest !== null && (gateAt === null || latestAt < gateAt)) {
        return {
          kind: 'refined',
          text: `已精炼 · ${elapsed(latestAt)}${edits(latest.applied, latest.rejected)}`,
          title: latest.summary ? `本会话精炼：${latest.summary}` : '本会话最近一次精炼',
        }
      }

      // Nothing this turn, nothing this conversation: the card stays away
      // rather than replaying an older turn's verdict as today's news.
      return null
    }

    function DaydreamBadge(props) {
      const developerOff = useDeveloperModeOff()
      const sessionId = typeof props?.sessionId === 'string' ? props.sessionId : ''
      const turn = typeof props?.turn?.turn === 'number' ? props.turn.turn : null
      const [badge, setBadge] = useState(null)

      useEffect(() => {
        if (developerOff) {
          setBadge(null)
          return undefined
        }
        if (sessionId === '' || turn === null) return undefined
        let stopped = false
        let timer = null
        const started = Date.now()
        const read = async (fresh = false) => {
          try {
            const [daydream, approvals, personaBody] = await Promise.all([
              cached('/daydream', fresh),
              cached('/approvals', fresh),
              cached(PERSONA_CANDIDATES, fresh, readJsonAt).catch(() => null),
            ])
            if (stopped) return
            const personaPending = Array.isArray(personaBody?.candidates)
              ? personaBody.candidates.filter((candidate) => candidate?.status === 'pending').length
              : 0
            const next = badgeOf(daydream, approvals, personaPending, sessionId, turn, Date.now())
            setBadge(next)
            if (next !== null) return
            // The gate writes its verdict a few seconds after the turn ends,
            // so a card mounted on that very turn would otherwise never see
            // it. Keep asking while a verdict can still land on this turn; a
            // newer verdict (gate.lastTurn > turn) means this turn is past
            // history and the card stops asking.
            const gateTurn = Number.isInteger(daydream?.gate?.lastTurn) ? daydream.gate.lastTurn : null
            if (gateTurn !== null && gateTurn > turn) return
            if (Date.now() - started >= WAIT_LIMIT_MS) return
            timer = setTimeout(() => { void read(true) }, POLL_MS)
          } catch {
            // A footer card never breaks the page: a missing console, a
            // restarting host or a rejected read all mean "say nothing".
          }
        }
        void read()
        return () => { stopped = true; if (timer !== null) clearTimeout(timer) }
      }, [sessionId, turn, developerOff])

      if (badge === null) return null
      return h('section', {
        className: 'ddb-card',
        title: badge.title,
        'data-daydream-badge': badge.kind,
        'aria-label': '本轮白日梦状态',
      },
        h('span', { className: 'ddb-tag' }, '白日梦'),
        h('span', { className: 'ddb-text' }, badge.text),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        if (typeof document !== 'undefined') {
          // One sheet for the whole page: the card mounts once per finished
          // turn, and a sheet per mount would duplicate the same rules.
          const sheet = document.createElement('style')
          sheet.id = 'dsh-daydream-badge-css'
          sheet.textContent = CSS
          document.head.appendChild(sheet)
          ctx.effect(() => () => { sheet.remove() }, 'dsh-daydream-badge: turn-tail sheet')
        }
        ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({
          name: 'conversation.chat.turnTail',
          id: 'daydream-badge',
          // 6 = directly under the memory card (order 5), not beside the usage row.
          order: 6,
        }, DaydreamBadge))
      },
    }
  },
})
