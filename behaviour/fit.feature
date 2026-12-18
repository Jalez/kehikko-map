@UC-MAP-7 @world:browser
Feature: The whole Map fits, with no pan or zoom
  Every node and line shows inside the container, at whatever size Kehikot draws it: the nodes get smaller as the
  container does, and nothing scrolls, pans or zooms. Too small even for that, the Map is one button with the counts,
  which asks Kehikot to show it large. Measured in the real page in a browser.

  Background:
    Given Root holds "Design, Build, Ship, Docs"
    And "Build" waits for "Design"
    And "Ship" waits for "Build"
    And "Design" is working
    And "Docs" needs the person: "Which docs?"

  Scenario: The Map fits a large container and a small one, and never moves
    Given the Map's container is 1200 by 800 pixels
    When the person is looking at the Map of Root
    Then every one of "Design, Build, Ship, Docs" is wholly in view, and nothing scrolls
    And the wheel, a pinch and a drag over the Map leave it where it is
    When the Map's container is 600 by 400 pixels
    Then every one of "Design, Build, Ship, Docs" is wholly in view, and nothing scrolls
    And its nodes are drawn smaller than before
    When the Map's container is 300 by 260 pixels
    Then every one of "Design, Build, Ship, Docs" is wholly in view, and nothing scrolls
    And its nodes are drawn smaller than before

  Scenario: Too small for the Map, it is one button with the counts, which shows it large
    Given the Map's container is 80 by 80 pixels
    When the person is looking at the Map of Root
    Then the Map is one button saying "The Map of Root: 1 needs you, 0 stalled, 2 blocked, 1 working, 0 paused, 0 ready, 0 done. Shows it large."
    When the person presses the Map's one button
    Then Kehikot is asked to show the Map large
    And every one of "Design, Build, Ship, Docs" is wholly in view, and nothing scrolls
