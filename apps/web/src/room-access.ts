import { useEffect, useState } from 'react'

export function useRoomAccess() {
  const [enabled, setEnabled] = useState(false)
  useEffect(() => {
    void fetch('/api/room-access')
      .then((r) => r.json() as Promise<{ enabled: boolean }>)
      .then((value) => setEnabled(value.enabled === true))
      .catch(() => setEnabled(false))
  }, [])
  return enabled
}
