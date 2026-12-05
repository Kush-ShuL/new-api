/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { z } from 'zod'

export const HOME_STYLES = [
  'original',
  'solar',
  'ribbon',
  'geometry',
  'refraction',
] as const

export const appearanceSchema = z.object({
  glassEnabled: z.boolean(),
  background: z.string().max(1_500_000),
  imageOpacity: z.number().int().min(0).max(100),
  maskOpacity: z.number().int().min(0).max(100),
  surfaceOpacity: z.number().int().min(0).max(100),
  blurStrength: z.number().int().min(0).max(60),
  homeStyle: z.enum(HOME_STYLES),
  homeTransparent: z.boolean(),
  homeFollowGlass: z.boolean(),
})

export type Appearance = z.infer<typeof appearanceSchema>

export const DEFAULT_APPEARANCE: Appearance = {
  glassEnabled: false,
  background: '',
  imageOpacity: 85,
  maskOpacity: 35,
  surfaceOpacity: 85,
  blurStrength: 20,
  homeStyle: 'solar',
  homeTransparent: false,
  homeFollowGlass: true,
}
