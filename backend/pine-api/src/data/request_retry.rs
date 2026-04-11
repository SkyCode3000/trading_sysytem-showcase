use super::*;

impl DataProvider {
    pub(super) async fn request_with_retry<F>(
        &self,
        mut build: F,
    ) -> Result<reqwest::Response, DataError>
    where
        F: FnMut() -> reqwest::RequestBuilder,
    {
        {
            let mut breaker = self.inner.circuit_breaker.lock().await;
            if !breaker.allow() {
                return Err(DataError::FetchError("Circuit breaker open".to_string()));
            }
        }

        let attempts = self.inner.max_retries.max(1) as usize;
        let mut last_error = None;

        for attempt in 0..attempts {
            let response = build().send().await;
            match response {
                Ok(resp) => {
                    if resp.status().is_success() {
                        let mut breaker = self.inner.circuit_breaker.lock().await;
                        breaker.record_success();
                        return Ok(resp);
                    }

                    let status = resp.status();
                    if should_retry_status(status) && attempt + 1 < attempts {
                        let retry_after = retry_after_delay(&resp);
                        sleep_with_backoff(attempt, retry_after).await;
                        continue;
                    }

                    let body = resp.text().await.unwrap_or_default();
                    let mut breaker = self.inner.circuit_breaker.lock().await;
                    breaker.record_failure();
                    return Err(DataError::ApiError {
                        status: status.as_u16(),
                        message: body,
                    });
                }
                Err(err) => {
                    last_error = Some(err.to_string());
                    if attempt + 1 < attempts {
                        sleep_with_backoff(attempt, None).await;
                        continue;
                    }
                    let mut breaker = self.inner.circuit_breaker.lock().await;
                    breaker.record_failure();
                    return Err(DataError::FetchError(
                        last_error.unwrap_or_else(|| "Request failed".to_string()),
                    ));
                }
            }
        }

        let mut breaker = self.inner.circuit_breaker.lock().await;
        breaker.record_failure();
        Err(DataError::FetchError(
            last_error.unwrap_or_else(|| "Request failed".to_string()),
        ))
    }
}
