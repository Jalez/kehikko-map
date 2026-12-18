@UC-MAP-3
Feature: What a line says
  A line carries no words on the canvas; hovering it, or Tab to it, says who waits for whom or which two share work,
  whether the wait still blocks, and whose the line is and why. The legend explains the lines drawn.

  Scenario: A waits-for line blocks until the one it waits for is done
    Given Root holds "Design, Build"
    And "Build" waits for "Design"
    And "Design" is working
    When the person is looking at the Map of Root
    Then the line between "Design" and "Build" says "Build waits for Design. Blocked: Design isn’t done."
    And the legend explains "waits for one not done yet (blocked)"
    When "Design" is done
    And Kehikot says the spaces changed
    Then the line between "Design" and "Build" says "Build waits for Design. Cleared: Design is done."

  Scenario: An agent's line says whose it is and why, and two that share work say so
    Given Root holds "Design, Build, Ship"
    And an agent linked "Ship" to wait for "Build", because "Ship needs the build"
    And "Design" and "Build" share work
    When the person is looking at the Map of Root
    Then the line between "Build" and "Ship" says "Ship waits for Build. Blocked: Build isn’t done. Why: Ship needs the build. Added by Claude, not kept yet."
    And the line between "Design" and "Build" says "Design and Build share work."
    And the legend explains "An agent’s link, not kept yet"
