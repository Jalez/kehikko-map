@UC-MAP-1
Feature: The sub-spaces of a space, as a flow
  The Map shows the direct sub-spaces of the space the kehikko stands in, first to last in their order: one that waits
  for another comes after it. The same rule at every depth, Root included. The ones the person finished fold away
  under one "Finished" line.

  Scenario: Root's sub-spaces come in the order they wait for each other
    Given Root holds "Ship, Build, Design"
    And "Ship" waits for "Design"
    And "Build" waits for "Design"
    And "Ship" waits for "Build"
    When the person is looking at the Map of Root
    Then the Map shows "Design, Build, Ship"

  Scenario: A space's own Map is drawn the same way, and what was finished folds away
    Given Root holds "Build"
    And "Build" holds "UI, API, Spike"
    And "UI" waits for "API"
    And the person finished "Spike"
    When the person is looking at the Map of "Build"
    Then the Map shows "API, UI"
    And "Spike" is folded under Finished
