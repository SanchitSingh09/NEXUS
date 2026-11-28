from app.agents.tools.base import BaseTool, ToolContext, ToolRegistry, ToolResult
from app.agents.tools.read_tools import READ_TOOLS
from app.agents.tools.write_tools import WRITE_TOOLS


def build_default_registry() -> ToolRegistry:
    reg = ToolRegistry()
    for tool_cls in (*READ_TOOLS, *WRITE_TOOLS):
        reg.register(tool_cls())
    return reg


__all__ = ["BaseTool", "ToolContext", "ToolRegistry", "ToolResult", "build_default_registry"]
