@UC-MAP-10 @world:browser
Feature: Working the Map from the keyboard
  Tab reaches every node, in the order of their chain, and every line; Enter opens what it reaches. A node's menu is
  tiles: the arrow keys move between them, Enter presses one, Escape closes the menu and focus goes back to the node.
  Played in the real page in a browser.

  Background:
    Given Root holds "Ship, Build, Design"
    And "Build" waits for "Design"
    And "Ship" waits for "Build"

  Scenario: Tab reaches every node in the order of their chain, and every line
    When the person is looking at the Map of Root
    And the person tabs through the Map
    Then Tab reaches the nodes "Design, Build, Ship", in that order
    And Tab reaches the line "Build waits for Design"
    And Tab reaches the line "Ship waits for Build"

  Scenario: Enter opens a node's menu, the arrow keys move between its tiles, and Escape closes it
    When the person is looking at the Map of Root
    And the person tabs to "Build"
    And the person presses Enter
    Then the menu of "Build" is open, focus on its tile "Open"
    When the person presses ArrowRight
    Then focus is on the tile "Start"
    When the person presses ArrowDown
    Then focus is on the tile "Go in"
    When the person presses ArrowDown
    Then focus is on the tile "Section"
    When the person presses End
    Then focus is on the tile "Links"
    When the person presses Home
    Then focus is on the tile "Open"
    When the person presses Escape
    Then the menu is closed and focus is back on "Build"

  Scenario: The person links two sub-spaces from the keyboard alone
    When the person is looking at the Map of Root
    And the person tabs to "Ship"
    And the person presses Enter
    And the person presses End
    And the person presses ArrowLeft 2 times
    Then focus is on the tile "Waits for"
    When the person presses Enter
    Then the menu shows "Waits for: Ship"
    And focus is on the tile "Design"
    When the person presses Enter
    Then the menu is closed and focus is back on "Ship"
    And the Map draws the line "Ship waits for Design"

  Scenario: Enter on a line opens what can be done with it
    Given an agent linked "Ship" to wait for "Design", because "Ship needs the design"
    When the person is looking at the Map of Root
    And the person tabs to the line "Ship waits for Design"
    And the person presses Enter
    Then the line's menu offers "Let Ship start on Design’s unmerged branch, Keep this link, Take it back"
