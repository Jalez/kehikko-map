@UC-MAP-20
Feature: The /design-flow skill
  The Map offers one skill, /design-flow, in Kehikot's Settings › Skills like any module's. Its text is served with
  this Map's real address filled in, and has the agent read and link with the Map's own tools.

  Scenario: Kehikot is offered /design-flow, with the Map's tools and address in it
    When Kehikot reads the skills Map offers
    Then Map offers "design-flow"
    And the text of "design-flow" has the agent use "mcp__map__read_map" and "mcp__map__link_spaces"
    And the text of "design-flow" names the address Map serves on
