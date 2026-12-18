@UC-MAP-5
Feature: Runs at work and starts that wait
  From Kehikot's runs, read on its news of the spaces: which conversation works in a space and for how long, and a
  start that waits for room, with its place in the queue. Cancel is only ever the person's press.

  Scenario: A run at work and a waiting start are said, and the person cancels the start
    Given Root holds "Login, Search"
    And "Login" has had a run at work for 12 minutes: "Fix login" in Claude
    And a start "Index it" waits in "Search", 2nd in Root's queue, for room
    When the person is looking at the Map of Root
    Then "Login" says of its runs "Working: “Fix login” in Claude, session 4f2a91c0, for 12 min"
    And "Search" is marked "Queued · 2nd"
    And "Search" says of its runs "Queued 2nd in Root’s queue: “Index it”, waits for room: 3 of 3 runs at work"
    When the person cancels the start waiting in "Search"
    Then "Search" is not marked queued
