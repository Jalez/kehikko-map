@UC-MAP-18
Feature: An agent reads the Map
  read_map gives an agent the project's spaces, each one's state and why, and the edges between them with whose each
  is; `only` narrows the spaces listed to what needs the person, is blocked, or is not done.

  Background:
    Given Root holds "Design, Build"
    And "Build" waits for "Design"
    And "Design" is working
    And "Build" needs the person: "Which database?"
    And an agent's conversation is in "Design"

  Scenario: An agent reads the whole Map
    When the agent reads the Map
    Then the agent reads "The Spaces Map of Shop"
    And the agent reads "- Build (build): needs you — Which database?"
    And the agent reads "- Build waits for Design — the person’s"

  Scenario: An agent reads only what needs the person
    When the agent reads the Map of what needs the person
    Then the agent reads "- Build (build): needs you — Which database?"
    But the agent does not read "- Design (design)"

  Scenario: A call from no place Kehikot knows is told how to name one
    When an agent with no place in Kehikot reads the Map
    Then the agent is refused with "This conversation isn’t recorded under any place. Name the project (and space) in the call"
