# InvestCircle – Testing and Verification

## Objective
The objective of testing was to verify that the major features of InvestCircle function correctly, handle invalid inputs and provide reliable responses.

## Testing Approaches

### 1. Black-box Testing
Testing the application's functionality through its user interface and API without examining the internal code.

The following features were checked:
- **Authentication:** Registration and login with valid and invalid credentials.
- **Discussion Posts:** Creating posts and checking empty or invalid submissions.
- **Voting:** Upvoting, downvoting and removing votes.
- **Comments and Replies:** Adding comments, rejecting empty comments and checking reply relationships.
- **Watchlist:** Adding, removing and handling duplicate stock entries.
- **Notifications:** Checking notification creation and read status.
- **News Reel:** Verifying financial news retrieval and handling missing API credentials.

### 2. White-box Testing
Testing the internal code, functions, conditions and implementation logic.

The following areas were examined:
- Authentication and JWT verification logic.
- Post and comment validation.
- Vote insertion, updating and removal logic.
- Database operations and user-specific data access.
- Finnhub API request handling and error conditions.
- Five-minute news cache, cache expiry and fallback behaviour.
- Duplicate headline filtering and company keyword matching.

## Important Test Scenarios

| Feature | Test Scenario | Expected Result |
|---|---|---|
| Login | Incorrect password | Login rejected |
| Posts | Submit an empty post | Invalid post rejected |
| Comments | Submit an empty comment | Invalid comment rejected |
| Voting | Change upvote to downvote | Existing vote updated |
| Watchlist | Add an existing stock again | Duplicate handled correctly |
| Notifications | Mark notification as read | Read status updated |
| News Reel | Finnhub API key unavailable | Endpoint handles request safely |
| News Cache | Request news within five minutes | Cached response returned |

## Testing Outcome

The project team reported successful completion of the functional checks. The tested features were verified against their expected behaviour, and the testing process helped identify and address potential issues in the application's functionality.

## Conclusion

Testing helped verify the correctness and reliability of InvestCircle's authentication, discussion system, voting, comments, watchlist, notifications and financial news integration.
