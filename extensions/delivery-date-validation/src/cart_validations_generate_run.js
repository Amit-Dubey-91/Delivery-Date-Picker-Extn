// @ts-check

import {
  parseDeliveryConfig,
  validateDeliveryDate,
} from './delivery_date_rules.js';

/**
 * @typedef {import("../generated/api").CartValidationsGenerateRunInput} CartValidationsGenerateRunInput
 * @typedef {import("../generated/api").CartValidationsGenerateRunResult} CartValidationsGenerateRunResult
 */

/**
 * @param {CartValidationsGenerateRunInput} input
 * @returns {CartValidationsGenerateRunResult}
 */
export function cartValidationsGenerateRun(input) {
  // Do not block cart interactions before the buyer reaches checkout
  if (input.buyerJourney?.step === 'CART_INTERACTION') {
    return {
      operations: [
        {
          validationAdd: {
            errors: [],
          },
        },
      ],
    };
  }

  const selectedDate = input.cart.attribute?.value ?? '';
  const todayDate = input.shop.localTime.date;
  const config = parseDeliveryConfig(input.shop.metafield?.jsonValue);

  const errorMessage = validateDeliveryDate({
    selectedDate,
    todayDate,
    config,
  });

  const errors = errorMessage
    ? [
        {
          message: errorMessage,
          target: '$.cart',
        },
      ]
    : [];

  return {
    operations: [
      {
        validationAdd: {
          errors,
        },
      },
    ],
  };
}
