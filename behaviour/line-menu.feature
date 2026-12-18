@UC-MAP-12
Feature: A line's own menu
  A line's menu keeps or takes back an agent's link, removes the person's own, and lets the waiting space start early
  on the other's unmerged branch. A line set by a plan or between spaces inside is changed there, not here.

  Scenario: The person keeps an agent's link
    Given Root holds "Build, Ship"
    And an agent linked "Ship" to wait for "Build", because "Ship needs the build"
    When the person is looking at the Map of Root
    Then the line between "Build" and "Ship" offers "Let Ship start on Build’s unmerged branch, Keep this link, Take it back"
    When the person presses "Keep this link" on the line between "Build" and "Ship"
    Then the line between "Build" and "Ship" says "Ship waits for Build. Blocked: Build isn’t done. Why: Ship needs the build."

  Scenario: The person takes an agent's link back
    Given Root holds "Build, Ship"
    And an agent linked "Ship" to wait for "Build", because "Ship needs the build"
    When the person is looking at the Map of Root
    And the person presses "Take it back" on the line between "Build" and "Ship"
    Then no line is drawn between "Build" and "Ship"

  Scenario: The person lets a waiting space start early, then removes their own line
    Given Root holds "Build, Ship"
    And "Ship" waits for "Build"
    When the person is looking at the Map of Root
    And the person presses "Let Ship start on Build’s unmerged branch" on the line between "Build" and "Ship"
    Then the line between "Build" and "Ship" says "Ship waits for Build. Ship may start on Build’s unmerged branch."
    And "Ship" says "Not started"
    When the person presses "Remove this link" on the line between "Build" and "Ship"
    Then no line is drawn between "Build" and "Ship"
