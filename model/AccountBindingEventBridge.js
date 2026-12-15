import { EventEmitter } from 'node:events'

const BUS_KEY = Symbol.for('miyoushe.ltuid-binding-events.v1')
const EVENT_NAME = 'ltuid-binding-changed'

export function getLtuidBindingEventBus() {
  let bus = globalThis[BUS_KEY]
  if (!bus || typeof bus.on !== 'function' || typeof bus.emit !== 'function') {
    bus = new EventEmitter()
    Object.defineProperty(globalThis, BUS_KEY, {
      value: bus,
      configurable: true,
      writable: true
    })
  }
  return bus
}

export function emitLtuidBindingChanged({ userId, addedLtuids = [], removedLtuids = [], source = 'unknown' } = {}) {
  const qq = String(userId || '').trim()
  if (!/^\d{5,12}$/u.test(qq)) return false

  const added = [...new Set((addedLtuids || []).map(value => String(value || '').trim()).filter(value => /^\d{4,12}$/u.test(value)))]
  const removed = [...new Set((removedLtuids || []).map(value => String(value || '').trim()).filter(value => /^\d{4,12}$/u.test(value)))]
  if (!added.length && !removed.length) return false

  getLtuidBindingEventBus().emit(EVENT_NAME, {
    userId: qq,
    addedLtuids: added,
    removedLtuids: removed,
    source: String(source || 'unknown').slice(0, 32),
    occurredAt: Date.now()
  })
  return true
}

export { EVENT_NAME as LTUID_BINDING_EVENT_NAME }
