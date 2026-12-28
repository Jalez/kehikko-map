@UC-MAP-21 @world:browser
Feature: Following branches in Tree
  Scenario: Fold a branch, resize the Map and open a deep descendant
    Given Root holds "Build, Ship"
    And "Build" holds "API, Archive"
    And "API" is done
    And "Archive" is done
    And "API" holds "Orders"
    And "Orders" holds "Returns"
    And "Ship" holds "Release"
    And "Returns" is working
    When the person is looking at the Map of Root
    And the person chooses Tree in the header
    And the person folds Ship with the keyboard
    Then the Build branch stays open through changes of size and theme
    And the kehikko has not moved
    When the project grows many more branches
    Then the tree scrolls to the new spaces
    When the kehikko moves to Build
    Then the tree starts at Build
    And Not done keeps the path to Returns
    When the person opens Returns with the keyboard
    Then the kehikko goes to "Returns"

  Scenario: Choose Tree when the host leaves the menus to Map
    Given Root holds "Design, Build"
    And the host leaves the menus to Map
    When the person is looking at the Map of Root
    And the person chooses Tree in the fallback menu
    Then the tree shows both Design and Build under Root
