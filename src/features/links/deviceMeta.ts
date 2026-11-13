import { BellRing, Box, Cctv, Crosshair, DoorOpen, Drone } from 'lucide-react'
import type { MenuIcon } from '@/components/context-menu'
import type { DeviceKind } from '@/model'

/** Distinct lucide glyph per kind of device (lists on both sides of the link). */
export const DEVICE_ICONS: Record<DeviceKind, MenuIcon> = {
  camera: Cctv,
  turret: Crosshair,
  door: DoorOpen,
  drone: Drone,
  alarm: BellRing,
  other: Box,
}
