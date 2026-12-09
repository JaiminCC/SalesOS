# Revenue forecasting

Forecast for one opportunity is `amount_minor * probability_bps / 10000`, using integer division. The probability is the value stored on the opportunity, not a lead score.

The forecast status is `FORECAST_ESTIMATE`. It is not pipeline value, not closed-won value, and not recognized revenue. Currencies are listed separately. There is no configured exchange-rate snapshot, so a single converted total is `UNAVAILABLE` and is not shown.
