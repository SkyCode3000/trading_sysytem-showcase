use super::*;

impl DataProvider {
    pub(super) async fn request_with_retry<F>(
        &self,
        build: F,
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

        let result = self.send_with_retry(build).await;
        let mut breaker = self.inner.circuit_breaker.lock().await;
        if result.is_ok() {
            breaker.record_success();
        } else {
            breaker.record_failure();
        }
        result
    }

    pub(super) async fn request_binance_with_retry(
        &self,
        path: &str,
    ) -> Result<reqwest::Response, DataError> {
        let urls = self.binance_url_candidates(path);
        let mut last_error = None;
        for (attempt_index, (url_index, url)) in urls.iter().enumerate() {
            match self
                .send_with_retry(|| self.inner.client.get(url.as_str()))
                .await
            {
                Ok(response) => {
                    self.remember_binance_url_success(*url_index);
                    let mut breaker = self.inner.circuit_breaker.lock().await;
                    breaker.record_success();
                    return Ok(response);
                }
                Err(err) => {
                    if non_fallback_binance_error(&err) {
                        tracing::warn!(
                            url = %url,
                            error = %err,
                            "Binance request failed with a non-fallback error"
                        );
                        return Err(err);
                    }
                    tracing::warn!(
                        url = %url,
                        fallback_index = attempt_index,
                        fallback_total = urls.len(),
                        error = %err,
                        "Binance request failed; trying fallback endpoint"
                    );
                    last_error = Some(err);
                }
            }
        }

        let mut breaker = self.inner.circuit_breaker.lock().await;
        breaker.record_failure();
        Err(last_error.unwrap_or_else(|| {
            DataError::FetchError("Binance request failed before send".to_string())
        }))
    }

    async fn send_with_retry<F>(&self, mut build: F) -> Result<reqwest::Response, DataError>
    where
        F: FnMut() -> reqwest::RequestBuilder,
    {
        let attempts = self.inner.max_retries.max(1) as usize;
        let mut last_error = None;

        for attempt in 0..attempts {
            let response = build().send().await;
            match response {
                Ok(resp) => {
                    if resp.status().is_success() {
                        return Ok(resp);
                    }

                    let status = resp.status();
                    if should_retry_status(status) && attempt + 1 < attempts {
                        let retry_after = retry_after_delay(&resp);
                        sleep_with_backoff(attempt, retry_after).await;
                        continue;
                    }

                    let body = resp.text().await.unwrap_or_default();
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
                    return Err(DataError::FetchError(
                        last_error.unwrap_or_else(|| "Request failed".to_string()),
                    ));
                }
            }
        }

        Err(DataError::FetchError(
            last_error.unwrap_or_else(|| "Request failed".to_string()),
        ))
    }
}

fn non_fallback_binance_error(error: &DataError) -> bool {
    matches!(
        error,
        DataError::ApiError {
            status: 400 | 404,
            ..
        }
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn binance_400_errors_do_not_try_all_fallback_hosts() {
        let error = DataError::ApiError {
            status: 400,
            message: r#"{"code":-1121,"msg":"Invalid symbol."}"#.to_string(),
        };

        assert!(non_fallback_binance_error(&error));
    }

    #[test]
    fn binance_rate_limits_can_try_fallback_hosts() {
        let error = DataError::ApiError {
            status: 429,
            message: "rate limited".to_string(),
        };

        assert!(!non_fallback_binance_error(&error));
    }
}
