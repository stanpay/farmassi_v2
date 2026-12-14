import type { SavedAddress } from '../types/models'

export function normalizeAddressPart(value?: string | null) {
  return (value ?? '').trim().replace(/\s+/g, ' ')
}

export function addressKey(address: string, detail?: string | null, zonecode?: string | null) {
  return `${normalizeAddressPart(address)}|${normalizeAddressPart(detail)}|${normalizeAddressPart(zonecode)}`
}

export function alreadySavedAddress(
  list: SavedAddress[],
  form: { address: string; address_detail: string; zonecode: string },
) {
  const key = addressKey(form.address, form.address_detail, form.zonecode)
  return list.some((addr) => addressKey(addr.address, addr.address_detail, addr.zonecode) === key)
}

export function uniqueSavedAddresses(list: SavedAddress[]) {
  const seen = new Map<string, SavedAddress>()
  for (const addr of list) {
    const key = addressKey(addr.address, addr.address_detail, addr.zonecode)
    const prev = seen.get(key)
    if (!prev) {
      seen.set(key, addr)
      continue
    }
    const addrUsed = addr.last_used_at ?? addr.created_at
    const prevUsed = prev.last_used_at ?? prev.created_at
    if (addr.is_default && !prev.is_default) seen.set(key, addr)
    else if (addr.is_default === prev.is_default && addrUsed > prevUsed) seen.set(key, addr)
  }
  return [...seen.values()]
}
