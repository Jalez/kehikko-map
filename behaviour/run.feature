@UC-MAP-15
Feature: Starting and stopping work from the Map
  Start asks Kehikot to start agent work in a space; Kehikot's own dialog asks the person which agent, and whether,
  every time. While the work Map started runs, the node offers Stop. No agent can press Start.

  Scenario: The person starts work in a space, and stops it
    Given Root holds "Login"
    And "Login" is ready
    When the person is looking at the Map of Root
    Then "Login" offers "Start, Open"
    When the person presses Start on "Login"
    Then Kehikot is asked to start "Work on Login" in "Login"
    And the person is told "Choose the agent and confirm in Kehikot’s dialog."
    When "Login" is working
    And Kehikot says the spaces changed
    Then "Login" offers "Stop, Open"
    When the person presses Stop on "Login"
    Then Kehikot is asked to stop the work Map started in "Login"

  Scenario: With no agent on the kehikko, Start says what to do
    Given Root holds "Login"
    And no agent module is on the kehikko
    When the person is looking at the Map of Root
    And the person presses Start on "Login"
    Then the person is told "No agent is in use here to start it. Put an agent module on this kehikko, then press Start again."

  Scenario: A blocked space offers no Start, and no agent may press one
    Given Root holds "Design, Build"
    And "Build" waits for "Design"
    When the person is looking at the Map of Root
    Then "Build" offers "Open"
    And an agent may press only "View, Show" in the header
