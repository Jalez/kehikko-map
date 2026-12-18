@UC-MAP-11
Feature: Linking two sub-spaces by drawing
  Drawing from one node to another offers two links: the one drawn to waits for the one drawn from, or the two share
  work. Kehikot keeps the rules; a link it refuses is one plain line saying why.

  Scenario: The person draws a waits-for line
    Given Root holds "Design, Build"
    When the person is looking at the Map of Root
    And the person draws from "Design" to "Build" and picks "Build waits for Design"
    Then the line between "Design" and "Build" says "Build waits for Design. Blocked: Design isn’t done."

  Scenario: A line that would make a loop is refused, in words
    Given Root holds "Design, Build"
    And "Build" waits for "Design"
    When the person is looking at the Map of Root
    And the person draws from "Build" to "Design" and picks "Design waits for Build"
    Then the person is told "Not changed. That would make a loop: Design waits for Build, which waits for Design. Nothing was linked."
