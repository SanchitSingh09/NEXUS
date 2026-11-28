class LLMError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


class LLMTimeout(LLMError):
    def __init__(self, message: str = "LLM request timed out") -> None:
        super().__init__("LLM_TIMEOUT", message)


class LLMUnavailable(LLMError):
    def __init__(self, message: str = "LLM provider is unreachable") -> None:
        super().__init__("LLM_UNAVAILABLE", message)


class LLMBadOutput(LLMError):
    def __init__(self, message: str = "LLM returned invalid or unparseable output") -> None:
        super().__init__("LLM_BAD_OUTPUT", message)


class LLMRateLimited(LLMError):
    def __init__(self, message: str = "LLM provider rate limit exceeded") -> None:
        super().__init__("LLM_RATE_LIMITED", message)
