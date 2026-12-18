@UC-MAP-19
Feature: An agent links two spaces
  link_spaces links for the agent's conversation: Kehikot signs the link as that agent module's, keeps its why, and
  the person's Map marks it for them to keep or take back. A refusal is said in words, and nothing is linked.

  Scenario: An agent's link is marked on the person's Map as its own
    Given Root holds "Build, Ship"
    And an agent's conversation is in "Ship"
    When the agent links "Ship" to wait for "Build", because "Ship needs the build"
    Then the agent is told "Linked: Ship now waits for Build. It is marked on the person’s Map as an agent’s, with Take back."
    When the person is looking at the Map of Root
    Then the line between "Build" and "Ship" says "Ship waits for Build. Blocked: Build isn’t done. Why: Ship needs the build. Added by Claude, not kept yet."

  Scenario: An agent cannot take away the person's link
    Given Root holds "Build, Ship"
    And "Ship" waits for "Build"
    And an agent's conversation is in "Ship"
    When the agent takes back the link "Ship" waits for "Build"
    Then the agent is refused with "That link is the person’s; only they remove it."
    When the person is looking at the Map of Root
    Then the line between "Build" and "Ship" says "Ship waits for Build. Blocked: Build isn’t done."
