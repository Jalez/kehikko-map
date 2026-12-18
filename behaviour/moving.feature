@UC-MAP-8
Feature: Going in and coming back up
  Going into a sub-space moves the Map only, never the person's view. The header then offers the way back up and
  Open on the kehikko, which is the one press that moves the kehikko.

  Scenario: The person goes into a sub-space, opens it on the kehikko, and comes back up
    Given Root holds "Build, Ship"
    And "Build" holds "API, UI"
    When the person is looking at the Map of Root
    And the person goes into "Build"
    Then the Map shows "API, UI"
    And the header offers to go back up to "Root"
    And the kehikko has not moved
    When the person presses Open on the kehikko
    Then the kehikko goes to "Build"
    When the person goes back up to "Root"
    Then the Map shows "Build, Ship"

  Scenario: Open on a node takes the kehikko there
    Given Root holds "Build, Ship"
    When the person is looking at the Map of Root
    And the person presses Open on "Ship"
    Then the kehikko goes to "Ship"
