// ZYAM POS v4 — Hotel POS (master list): room board, housekeeping,
// check-in/checkout, guest folios, room service, restaurant billing.
import { useState } from 'react'
import { t, formatMoney } from '../../lib/i18n/index.js'
import { Icon } from '../../components/icons.jsx'
import { Button } from '../../components/Button.jsx'
import { Modal, Field, TextInput, Select } from '../../components/Modal.jsx'
import { Table, StatusPill } from '../../components/Table.jsx'
import { pushToast } from '../../components/feedback.jsx'
import { ModeShell, ModeStats, Crud, CollectModal, useModeStore, formatMoney as fm, localToday } from './shared.jsx'
import { addDays } from '../../lib/dates.js'

const ROOM_TONE = { free: 'green', occupied: 'amber', cleaning: 'grey' }

export default function Hotel() {
  const [store, update, add] = useModeStore()
  const [tab, setTab] = useState('rooms')
  const occupied = (store.hotelRooms || []).filter((r) => r.status === 'occupied').length
  const tabs = [
    { id: 'rooms', label: t('mx.hotel.rooms'), icon: Icon.home },
    { id: 'guests', label: t('mx.hotel.guests'), icon: Icon.users, count: (store.hotelGuests || []).filter((g) => g.status === 'checked-in').length },
    { id: 'housekeeping', label: t('mx.hotel.housekeeping'), icon: Icon.refresh, count: (store.hotelHousekeeping || []).filter((h) => h.status !== 'done').length },
    { id: 'folios', label: t('mx.hotel.folios'), icon: Icon.receipt },
    { id: 'roomService', label: t('mx.hotel.roomService'), icon: Icon.bowl },
  ]
  return (
    <ModeShell title={t('mx.hotel.title')} sub={t('mx.hotel.sub')} icon={<Icon.home size={26} />} tabs={tabs} active={tab} onTab={setTab}>
      <ModeStats stats={[
        { label: t('mx.hotel.occupied'), icon: <Icon.home size={18} />, value: occupied },
        { label: t('mx.hotel.freeRooms'), icon: <Icon.check size={18} />, value: (store.hotelRooms || []).filter((r) => r.status === 'free').length },
        { label: t('mx.hotel.inHouse'), icon: <Icon.users size={18} />, value: (store.hotelGuests || []).filter((g) => g.status === 'checked-in').length },
        { label: t('mx.hotel.openFolios'), icon: <Icon.wallet size={18} />, value: (store.hotelFolios || []).reduce((a, f) => a + (f.balance || 0), 0), money: true },
      ]} />
      {tab === 'rooms' && <RoomsTab store={store} update={update} add={add} />}
      {tab === 'guests' && <GuestsTab store={store} update={update} />}
      {tab === 'housekeeping' && (
        <Crud collection="hotelHousekeeping" rows={store.hotelHousekeeping}
          columns={[
            { key: 'room', label: t('mx.hotel.room') },
            { key: 'task', label: t('mx.hotel.task') },
            { key: 'assigned', label: t('mx.hotel.assigned') },
            { key: 'status', label: t('common.status'), render: (r) => <StatusPill tone={r.status === 'done' ? 'green' : 'amber'}>{r.status}</StatusPill> },
          ]}
          fields={[
            { key: 'room', label: t('mx.hotel.room'), required: true },
            { key: 'task', label: t('mx.hotel.task'), required: true },
            { key: 'assigned', label: t('mx.hotel.assigned') },
            { key: 'status', label: t('common.status'), type: 'select', options: ['pending', 'in-progress', 'done'] },
          ]}
          addLabel={t('mx.hotel.addTask')} defaults={{ status: 'pending' }}
          actions={[{ label: t('mx.hotel.markDone'), when: (r) => r.status !== 'done', onClick: (r, update2) => update2((s) => { const x = (s.hotelHousekeeping || []).find((h) => h.id === r.id); if (x) x.status = 'done' }) }]} />
      )}
      {tab === 'folios' && <FoliosTab store={store} update={update} />}
      {tab === 'roomService' && <RoomServiceTab store={store} update={update} />}
    </ModeShell>
  )
}

function RoomsTab({ store, update, add }) {
  const [checkInRoom, setCheckInRoom] = useState(null)
  const [f, setF] = useState({ name: '', phone: '', cnic: '', nights: 1, advance: 0 })
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const guestFor = (roomNo) => (store.hotelGuests || []).find((g) => g.room === roomNo && g.status === 'checked-in')
  const doCheckIn = () => {
    if (!String(f.name || '').trim() || !checkInRoom) return
    const nights = Math.max(1, Number(f.nights || 1))
    add('hotelGuests', {
      name: String(f.name).trim(), phone: String(f.phone || '').trim(), cnic: String(f.cnic || '').trim(),
      room: checkInRoom.no, checkIn: localToday(), checkOut: addDays(localToday(), nights),
      status: 'checked-in', advance: Number(f.advance || 0),
    })
    update((s) => {
      const r = (s.hotelRooms || []).find((x) => x.id === checkInRoom.id)
      if (r) r.status = 'occupied'
      const folio = (s.hotelFolios || []).find((x) => x.room === checkInRoom.no && (x.balance || 0) > 0)
      if (!folio) {
        s.hotelFolios = s.hotelFolios || []
        s.hotelFolios.unshift({ id: `hf-${Date.now()}`, guest: String(f.name).trim(), room: checkInRoom.no, charges: [{ label: `Room — ${nights} night${nights > 1 ? 's' : ''}`, amount: checkInRoom.rate * nights }], total: checkInRoom.rate * nights, paid: Number(f.advance || 0), balance: checkInRoom.rate * nights - Number(f.advance || 0) })
      }
    })
    pushToast(t('mx.hotel.checkedIn', { room: checkInRoom.no }), { success: true })
    setCheckInRoom(null); setF({ name: '', phone: '', cnic: '', nights: 1, advance: 0 })
  }
  const doCheckOut = (room) => {
    const g = guestFor(room.no)
    update((s) => {
      const r = (s.hotelRooms || []).find((x) => x.id === room.id)
      if (r) r.status = 'cleaning'
      const gg = (s.hotelGuests || []).find((x) => g && x.id === g.id)
      if (gg) gg.status = 'checked-out'
      s.hotelHousekeeping = s.hotelHousekeeping || []
      s.hotelHousekeeping.unshift({ id: `hh-${Date.now()}`, room: room.no, task: 'Clean after checkout', status: 'pending', assigned: 'Naseem' })
    })
    pushToast(t('mx.hotel.checkedOut', { room: room.no }), { success: true })
  }
  return (
    <div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {(store.hotelRooms || []).map((room) => {
          const g = guestFor(room.no)
          return (
            <div key={room.id} className="rounded-2xl border border-line bg-card p-4">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-lg font-bold"><Icon.home size={19} className="text-lime" />{t('mx.hotel.room')} {room.no}</span>
                <StatusPill tone={ROOM_TONE[room.status] || 'grey'}>{t(`mx.hotel.st${room.status}`)}</StatusPill>
              </div>
              <p className="mt-1 text-[13px] text-ink2">{room.type} · {formatMoney(room.rate)} / {t('mx.hotel.night')}</p>
              {g ? (
                <div className="mt-2 text-[13px] text-ink2">
                  <p className="font-semibold text-ink">{g.name}</p>
                  <p>{g.phone} · {t('mx.hotel.until')} {g.checkOut}</p>
                  <Button size="s" className="mt-3 w-full" onClick={() => doCheckOut(room)}>{t('mx.hotel.checkOut')}</Button>
                </div>
              ) : room.status === 'free' ? (
                <Button size="s" className="mt-3 w-full" onClick={() => { setCheckInRoom(room); setF({ name: '', phone: '', cnic: '', nights: 1, advance: 0 }) }}>{t('mx.hotel.checkIn')}</Button>
              ) : (
                <Button size="s" variant="secondary" className="mt-3 w-full" onClick={() => update((s) => { const r = (s.hotelRooms || []).find((x) => x.id === room.id); if (r) r.status = 'free' })}>{t('mx.hotel.markClean')}</Button>
              )}
            </div>
          )
        })}
      </div>
      <Modal open={!!checkInRoom} onClose={() => setCheckInRoom(null)} title={`${t('mx.hotel.checkIn')} — ${t('mx.hotel.room')} ${checkInRoom?.no || ''}`}
        footer={<>
          <Button variant="secondary" onClick={() => setCheckInRoom(null)}>{t('common.cancel')}</Button>
          <Button onClick={doCheckIn}>{t('mx.hotel.checkIn')}</Button>
        </>}>
        <div className="space-y-3">
          <Field label={`${t('mx.hotel.guestName')} *`}><TextInput value={f.name} onChange={(e) => set('name', e.target.value)} /></Field>
          <Field label={t('common.phone')}><TextInput value={f.phone} onChange={(e) => set('phone', e.target.value)} inputMode="tel" /></Field>
          <Field label={t('mx.hotel.cnic')}><TextInput value={f.cnic} onChange={(e) => set('cnic', e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('mx.hotel.nights')}><TextInput type="number" min="1" value={f.nights} onChange={(e) => set('nights', e.target.value)} /></Field>
            <Field label={t('mx.hotel.advance')}><TextInput type="number" min="0" value={f.advance} onChange={(e) => set('advance', e.target.value)} /></Field>
          </div>
          <p className="text-[14px] text-ink2">{t('common.total')}: <b className="text-ink">{formatMoney((checkInRoom?.rate || 0) * Math.max(1, Number(f.nights || 1)))}</b></p>
        </div>
      </Modal>
    </div>
  )
}

function GuestsTab({ store, update }) {
  return (
    <Table
      columns={[
        { key: 'name', label: t('mx.hotel.guestName') },
        { key: 'phone', label: t('common.phone') },
        { key: 'cnic', label: t('mx.hotel.cnic') },
        { key: 'room', label: t('mx.hotel.room') },
        { key: 'checkIn', label: t('mx.hotel.checkInDate') },
        { key: 'checkOut', label: t('mx.hotel.checkOutDate') },
        { key: 'advance', label: t('mx.hotel.advance'), numeric: true, render: (r) => fm(r.advance) },
        { key: 'status', label: t('common.status'), render: (r) => <StatusPill tone={r.status === 'checked-in' ? 'green' : 'grey'}>{r.status}</StatusPill> },
      ]}
      rows={store.hotelGuests || []} />
  )
}

function FoliosTab({ store, update }) {
  const [collect, setCollect] = useState(null)
  return (
    <div>
      <Table
        columns={[
          { key: 'guest', label: t('mx.hotel.guestName') },
          { key: 'room', label: t('mx.hotel.room') },
          { key: 'charges', label: t('mx.hotel.charges'), render: (r) => (r.charges || []).map((c) => `${c.label} — ${formatMoney(c.amount)}`).join(', ') },
          { key: 'total', label: t('common.total'), numeric: true, render: (r) => fm(r.total) },
          { key: 'paid', label: t('common.paid'), numeric: true, render: (r) => fm(r.paid) },
          { key: 'balance', label: t('common.balance'), numeric: true, render: (r) => fm(r.balance) },
          { key: 'action', label: '', render: (r) => (
            <span className="flex gap-1.5">
              {r.balance > 0 && <Button size="s" onClick={() => setCollect(r)}>{t('mx.collect')}</Button>}
              <Button size="s" variant="secondary" icon={<Icon.printer size={14} />} onClick={() => window.print()}>{t('common.print')}</Button>
            </span>
          ) },
        ]}
        rows={store.hotelFolios || []} />
      <CollectModal open={!!collect} onClose={() => setCollect(null)} title={`${t('mx.collect')} — ${collect?.guest || ''} · ${t('mx.hotel.room')} ${collect?.room || ''}`}
        balance={collect?.balance || 0}
        onCollect={(amount) => {
          update((s) => {
            const f = (s.hotelFolios || []).find((x) => x.id === collect.id)
            if (f) { f.paid += amount; f.balance -= amount; if (f.balance <= 0) f.balance = 0 }
          })
          setCollect(null)
          pushToast(t('common.saved'), { success: true })
        }} />
    </div>
  )
}

function RoomServiceTab({ store, update }) {
  const [room, setRoom] = useState('')
  const [item, setItem] = useState('')
  const [amount, setAmount] = useState('')
  const occupiedRooms = (store.hotelRooms || []).filter((r) => r.status === 'occupied')
  const addCharge = () => {
    const r = (store.hotelRooms || []).find((x) => x.no === room)
    if (!r || !String(item || '').trim() || Number(amount) <= 0) return
    const guest = (store.hotelGuests || []).find((g) => g.room === room && g.status === 'checked-in')
    update((s) => {
      let folio = (s.hotelFolios || []).find((x) => x.room === room && (x.balance || 0) > 0)
      if (!folio) {
        folio = { id: `hf-${Date.now()}`, guest: guest?.name || 'Guest', room, charges: [], total: 0, paid: 0, balance: 0 }
        s.hotelFolios = s.hotelFolios || []
        s.hotelFolios.unshift(folio)
      }
      folio.charges.push({ label: String(item).trim(), amount: Number(amount) })
      folio.total += Number(amount); folio.balance += Number(amount)
    })
    pushToast(t('mx.hotel.serviceAdded'), { success: true })
    setItem(''); setAmount('')
  }
  return (
    <div className="max-w-2xl rounded-2xl border border-line bg-card p-5">
      <h3 className="font-semibold">{t('mx.hotel.roomService')}</h3>
      <p className="mt-1 text-[13px] text-ink2">{t('mx.hotel.serviceNote')}</p>
      <div className="mt-4 space-y-3">
        <Field label={t('mx.hotel.room')}>
          <Select value={room} onChange={(e) => setRoom(e.target.value)}>
            <option value="">{t('common.selectBusiness')}</option>
            {occupiedRooms.map((r) => <option key={r.id} value={r.no}>{t('mx.hotel.room')} {r.no} — {(store.hotelGuests || []).find((g) => g.room === r.no && g.status === 'checked-in')?.name || ''}</option>)}
          </Select>
        </Field>
        <Field label={t('mx.hotel.serviceItem')}><TextInput value={item} onChange={(e) => setItem(e.target.value)} placeholder="Dinner — Chicken Karahi" /></Field>
        <Field label={t('common.amount')}><TextInput type="number" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
        <Button disabled={!room || !String(item || '').trim() || Number(amount) <= 0} onClick={addCharge}>{t('mx.hotel.addCharge')}</Button>
      </div>
    </div>
  )
}
