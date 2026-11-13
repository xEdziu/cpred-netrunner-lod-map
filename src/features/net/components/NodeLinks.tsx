import { useMemo } from 'react'
import { MapPin, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { Scene } from '@/model'
import { SelectField } from '../../map/panels/fields'
import { DEVICE_ICONS } from '../../links/deviceMeta'
import { linkDevice } from '../../links/linkActions'
import { showDeviceOnMap } from '../../links/linkNav'
import { allDevices, deviceName, devicesOfNode, linkCandidates } from '../../links/links'

const ICON_BTN = 'size-8 pointer-coarse:size-11'

/** Devices of the map linked to a Węzeł kontrolny: show on the map, unlink, link another one. */
export function NodeLinks({ scene, floorId, contentId }: { scene: Scene; floorId: string; contentId: string }) {
  const linked = useMemo(() => devicesOfNode(scene.map, contentId), [scene.map, contentId])
  const candidates = useMemo(() => linkCandidates(scene.map, scene.net, contentId), [scene.map, scene.net, contentId])
  const anyDevice = useMemo(() => allDevices(scene.map).length > 0, [scene.map])
  return (
    <div className="flex flex-col gap-2" data-testid="node-links">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Urządzenia na mapie</p>
      {linked.length === 0 ? (
        <p className="text-sm text-muted-foreground">{anyDevice ? 'Brak powiązanych urządzeń.' : 'Brak urządzeń na mapie.'}</p>
      ) : (
        <ul className="flex flex-col gap-1" aria-label="Powiązane urządzenia">
          {linked.map(({ el }) => {
            const Icon = DEVICE_ICONS[el.kind]
            const name = deviceName(el)
            return (
              <li key={el.id} className="flex items-center gap-1 border border-border pl-2" data-testid="node-device">
                <Icon className="size-4 shrink-0 text-net" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-sm">{name}</span>
                <Button
                  variant="ghost"
                  className={ICON_BTN}
                  aria-label={`Pokaż na mapie: ${name}`}
                  title="Pokaż na mapie"
                  onClick={() => showDeviceOnMap(el.id)}
                >
                  <MapPin />
                </Button>
                <Button
                  variant="ghost"
                  className={ICON_BTN}
                  aria-label={`Odłącz: ${name}`}
                  title="Odłącz"
                  onClick={() => linkDevice(el.id, null)}
                >
                  <X />
                </Button>
              </li>
            )
          })}
        </ul>
      )}
      {candidates.length > 0 && (
        <SelectField
          label="Powiąż urządzenie"
          value=""
          options={[
            { value: '', label: 'Wybierz urządzenie…' },
            ...candidates.map((c) => ({
              value: c.id,
              label: c.linkedFloorLabel ? `${c.name} (teraz: Piętro ${c.linkedFloorLabel})` : c.name,
            })),
          ]}
          onChange={(id) => id && linkDevice(id, { floorId, contentId })}
        />
      )}
    </div>
  )
}
