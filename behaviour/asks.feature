@UC-MAP-17
Feature: Kind to a busy Kehikot
  The Map reads one at a time, and again only when Kehikot says the spaces changed. Going into a sub-space asks for
  its states alone. A slow or failed read keeps the Map it has and says one plain line.

  Scenario: Going into a sub-space asks for no new tree or links
    Given Root holds "Build"
    And "Build" holds "API, UI"
    When the person is looking at the Map of Root
    And the person goes into "Build"
    Then Kehikot was asked for no tree, links or runs since

  Scenario: News of the spaces reads the tree again
    Given Root holds "Build"
    When the person is looking at the Map of Root
    And "Ship" is added to Root
    And Kehikot says the spaces changed
    Then Kehikot was asked for the tree since
    And the Map shows "Build, Ship"

  Scenario: A busy Kehikot keeps the Map, with one line
    Given Root holds "Build"
    When the person is looking at the Map of Root
    And Kehikot is too busy to answer
    And Kehikot says the spaces changed
    Then the Map says "Kehikot is busy and didn’t answer; the map will update when it does."
    And the Map shows "Build"
