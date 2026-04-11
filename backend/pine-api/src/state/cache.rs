use super::*;

impl AppState {
    /// Store compiled IR
    pub async fn store_ir(&self, ir_id: String, program: IrProgram) {
        let mut cache = self.inner.ir_cache.write().await;
        cache.insert(ir_id, program);
    }

    /// Store compiler performance data for an IR id.
    pub async fn store_compile_perf(&self, ir_id: String, perf: CompilePerformance) {
        let mut cache = self.inner.compile_perf_cache.write().await;
        cache.insert(ir_id, perf);
    }

    /// Get compiler performance data for an IR id.
    pub async fn get_compile_perf(&self, ir_id: &str) -> Option<CompilePerformance> {
        let cache = self.inner.compile_perf_cache.read().await;
        cache.get(ir_id).cloned()
    }

    /// Get compiled IR
    pub async fn get_ir(&self, ir_id: &str) -> Option<IrProgram> {
        {
            let cache = self.inner.ir_cache.read().await;
            if let Some(program) = cache.get(ir_id) {
                return Some(program.clone());
            }
        }

        match self.inner.compiled_ir_repo.get_program(ir_id).await {
            Ok(Some(program)) => {
                let mut cache = self.inner.ir_cache.write().await;
                cache.insert(ir_id.to_string(), program.clone());
                Some(program)
            }
            Ok(None) => None,
            Err(err) => {
                warn!("Failed to load IR {} from database: {}", ir_id, err);
                None
            }
        }
    }
}
