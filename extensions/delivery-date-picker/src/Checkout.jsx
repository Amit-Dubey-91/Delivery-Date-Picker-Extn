import '@shopify/ui-extensions/preact';
import { render } from 'preact';
import { useState, useEffect } from 'preact/hooks';
import {
  DELIVERY_DATE_ATTRIBUTE_KEY,
  getEarliestDeliveryDate,
  getLatestDeliveryDate,
  getStoreTodayDate,
  isSunday,
  isValidDateString,
  parseDeliveryConfig,
} from './deliveryDateUtils.js';

export default async () => {
  render(<Extension />, document.body);
};

function Extension() {
  const canUpdateAttributes =
    shopify.instructions.value.attributes.canUpdateAttributes;

  // Read shared configuration from the custom.delivery_date_config Shop metafield
  const shopConfigEntry = shopify.appMetafields.value.find(
    (entry) =>
      entry.target.type === 'shop' &&
      entry.metafield.namespace === 'custom' &&
      entry.metafield.key === 'delivery_date_config',
  );
  const config = parseDeliveryConfig(shopConfigEntry?.metafield?.value);

  // Read persisted delivery date from the cart attribute
  const persistedAttribute = shopify.attributes.value.find(
    (attr) => attr.key === DELIVERY_DATE_ATTRIBUTE_KEY,
  );
  const persistedDate = persistedAttribute?.value ?? '';

  const [selectedDate, setSelectedDate] = useState(persistedDate);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Keep local state in sync when cart attributes rehydrate or change externally
  useEffect(() => {
    setSelectedDate(persistedDate);
  }, [persistedDate]);

  if (!canUpdateAttributes) {
    return (
      <s-banner heading={shopify.i18n.translate('heading')} tone="warning">
        {shopify.i18n.translate('attributesNotSupported')}
      </s-banner>
    );
  }

  const today = getStoreTodayDate(config.storeTimezone);
  const minDate = getEarliestDeliveryDate(today, config.processingDays);
  const maxDate = getLatestDeliveryDate(today, config.maxDaysAhead);
  const disallowHolidays = config.holidays.join(', ');

  const isSelectedDateValid =
    selectedDate !== '' &&
    isValidDateString(selectedDate) &&
    selectedDate >= minDate &&
    selectedDate <= maxDate &&
    !isSunday(selectedDate) &&
    !config.holidays.includes(selectedDate);

  async function handleDateChange(event) {
    const nextDate = event.currentTarget.value ?? '';

    if (nextDate === '') {
      setSelectedDate('');
      setErrorMessage(shopify.i18n.translate('noDateSelected'));
      setIsSaving(true);
      try {
        const result = await shopify.applyAttributeChange({
          type: 'removeAttribute',
          key: DELIVERY_DATE_ATTRIBUTE_KEY,
        });
        if (result.type === 'error') {
          setErrorMessage(result.message || shopify.i18n.translate('saveError'));
        }
      } catch {
        setErrorMessage(shopify.i18n.translate('saveError'));
      } finally {
        setIsSaving(false);
      }
      return;
    }

    if (
      !isValidDateString(nextDate) ||
      nextDate < minDate ||
      nextDate > maxDate ||
      isSunday(nextDate) ||
      config.holidays.includes(nextDate)
    ) {
      setErrorMessage(shopify.i18n.translate('invalidDateError'));
      return;
    }

    setSelectedDate(nextDate);
    setErrorMessage('');
    setIsSaving(true);

    try {
      const result = await shopify.applyAttributeChange({
        type: 'updateAttribute',
        key: DELIVERY_DATE_ATTRIBUTE_KEY,
        value: nextDate,
      });
      if (result.type === 'error') {
        setErrorMessage(result.message || shopify.i18n.translate('saveError'));
      }
    } catch {
      setErrorMessage(shopify.i18n.translate('saveError'));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <s-section heading={shopify.i18n.translate('heading')}>
      <s-stack direction="block" gap="base">
        <s-text type="strong">{shopify.i18n.translate('label')}</s-text>
        <s-text color="subdued">
          {shopify.i18n.translate('rulesHint', {
            minDate,
            maxDate,
            processingDays: String(config.processingDays),
          })}
        </s-text>

        <s-date-picker
          id="preferred-delivery-date"
          name={DELIVERY_DATE_ATTRIBUTE_KEY}
          type="single"
          value={selectedDate}
          defaultView={minDate.slice(0, 7)}
          allow={`${minDate}--${maxDate}`}
          disallowDays="sunday"
          disallow={disallowHolidays}
          disabled={isSaving}
          onChange={handleDateChange}
        />

        {isSaving && (
          <s-text color="subdued">{shopify.i18n.translate('saving')}</s-text>
        )}

        {errorMessage !== '' && (
          <s-banner tone="critical">{errorMessage}</s-banner>
        )}

        {!isSaving && errorMessage === '' && isSelectedDateValid && (
          <s-banner tone="success">
            {shopify.i18n.translate('selectedDate', { date: selectedDate })}
          </s-banner>
        )}

        {!isSaving && errorMessage === '' && selectedDate === '' && (
          <s-text color="subdued">
            {shopify.i18n.translate('noDateSelected')}
          </s-text>
        )}
      </s-stack>
    </s-section>
  );
}
