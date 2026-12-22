"""The automations listing (automations.py, AUTO-2): python3 tests/components/atom_home/test_automations.py"""
import pathlib
import sys
import types
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).parent))
import ha_stub  # noqa: E402

mod = ha_stub.load("automations")


class Template:
    """A templated target as HA's helpers hand it over: hashable, not orderable, not a string."""


class St:
    def __init__(self, entity_id, name, state="on"):
        self.entity_id, self.state, self.attributes = entity_id, state, {"friendly_name": name, "last_triggered": None}


class Hass:
    def __init__(self, *states):
        self.data = {}
        self.states = types.SimpleNamespace(async_all=lambda _domain: list(states))


class Listing(unittest.TestCase):
    def test_a_templated_target_does_not_take_the_whole_list_down(self):
        # the house's log, 22.12.2026: «automation listing failed: '<' not supported between instances of 'Template' and 'Template'»
        refs = {
            "automation.templated": ([Template(), Template(), "light.a"], [Template(), Template()], [Template(), Template(), "kitchen"]),
            "automation.plain": (["light.b"], [], []),
        }
        automation = types.ModuleType("homeassistant.components.automation")
        for i, name in enumerate(("entities_in_automation", "devices_in_automation", "areas_in_automation")):
            setattr(automation, name, lambda _hass, entity_id, i=i: refs[entity_id][i])
        components = types.ModuleType("homeassistant.components")
        components.automation = automation
        sys.modules["homeassistant.components"], sys.modules["homeassistant.components.automation"] = components, automation
        rows = {r["entityId"]: r for r in mod.automation_rows(Hass(St("automation.templated", "Templated"), St("automation.plain", "Plain")))}
        self.assertEqual(set(rows), set(refs))
        self.assertEqual((rows["automation.templated"]["entities"], rows["automation.templated"]["devices"], rows["automation.templated"]["areas"]), (["light.a"], [], ["kitchen"]))
        self.assertEqual(rows["automation.plain"]["entities"], ["light.b"])


if __name__ == "__main__":
    unittest.main()
