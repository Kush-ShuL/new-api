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
import { Link } from '@tanstack/react-router'
import { ArrowUpRight, Boxes } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'

export function HomeActions({ isAuthenticated }: { isAuthenticated: boolean }) {
  const { t } = useTranslation()
  return (
    <>
      <Button
        render={<Link to={isAuthenticated ? '/playground' : '/sign-in'} />}
        className='home-action-primary'
      >
        {t('Open playground')}
        <ArrowUpRight aria-hidden='true' />
      </Button>
      <Button
        render={<Link to='/pricing' />}
        variant='outline'
        className='home-action-secondary'
      >
        {t('Explore models')}
        <Boxes aria-hidden='true' />
      </Button>
    </>
  )
}
