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
import { useTranslation } from 'react-i18next'

import { getCurrencyLabel } from '@/lib/currency'
import { useSystemConfigStore } from '@/stores/system-config-store'

export function useQuotaFieldUnit(field: 'quota' | 'amount' = 'quota') {
  const { t } = useTranslation()
  const currency = useSystemConfigStore((state) => state.config.currency)
  const tokensOnly = currency.quotaDisplayType === 'TOKENS'
  const currencyLabel = getCurrencyLabel()
  // Native placeholders are plain text. The field label shows the uploaded unit.
  let placeholder: string | undefined
  if (tokensOnly) {
    placeholder =
      field === 'quota'
        ? t('Enter quota in tokens')
        : t('Enter amount in tokens')
  } else if (
    currency.quotaDisplayType !== 'CUSTOM' ||
    !currency.customCurrencyIcon
  ) {
    placeholder =
      field === 'quota'
        ? t('Enter quota in {{currency}}', { currency: currencyLabel })
        : t('Enter amount in {{currency}}', { currency: currencyLabel })
  }
  return { currencyLabel, tokensOnly, placeholder }
}
