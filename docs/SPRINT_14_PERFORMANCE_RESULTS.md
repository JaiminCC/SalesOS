# Sprint 14 performance results

No production capacity test was run. The local backup restore of the development database finished in 4542 ms and is a recovery measurement, not an API throughput measurement. Concurrent quota behavior is covered by the entitlement lock in `reserveUsage` and by the duplicate-event assertion, not by a load generator.

Do not treat these local timings as Contabo capacity.
