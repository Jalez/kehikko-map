@UC-MAP-9
Feature: The Map as a list
  View › List is the same Map as an ordered list, each link in words. Show › Not done leaves out what is done.

  Scenario: The person reads the Map as a list, then only what is not done
    Given Root holds "Ship, Build, Design"
    And "Build" waits for "Design"
    And "Ship" waits for "Build"
    And "Design" is done
    When the person is looking at the Map of Root
    And the person switches View to "list"
    Then the list reads "Design; Build (Build waits for Design); Ship (Ship waits for Build)"
    When the person switches Show to "not-done"
    Then the list reads "Build; Ship (Ship waits for Build)"
