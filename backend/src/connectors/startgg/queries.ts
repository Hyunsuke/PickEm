const EVENT_SUMMARY = `
  id name slug startAt
  videogame { name }
`;

export const SEARCH_BY_NAME = `
  query SearchByName($name: String!) {
    tournaments(query: { perPage: 10, filter: { name: $name } }) {
      nodes { name events { ${EVENT_SUMMARY} } }
    }
  }
`;

export const SEARCH_BY_SLUG = `
  query SearchBySlug($slug: String!) {
    tournament(slug: $slug) {
      name events { ${EVENT_SUMMARY} }
    }
  }
`;

export const EVENT = `
  query Event($id: ID!) {
    event(id: $id) {
      ${EVENT_SUMMARY}
      state
      tournament { name }
      phases { id name phaseOrder bracketType }
    }
  }
`;

export const EVENT_ENTRANTS = `
  query EventEntrants($id: ID!, $page: Int!, $perPage: Int!) {
    event(id: $id) {
      entrants(query: { page: $page, perPage: $perPage }) {
        pageInfo { totalPages }
        nodes { id name initialSeedNum standing { placement } }
      }
    }
  }
`;

export const EVENT_SETS = `
  query EventSets($id: ID!, $page: Int!, $perPage: Int!) {
    event(id: $id) {
      sets(page: $page, perPage: $perPage, sortType: ROUND) {
        pageInfo { totalPages }
        nodes {
          id round fullRoundText winnerId state startAt
          phaseGroup { displayIdentifier phase { id } }
          slots { entrant { id } standing { stats { score { value } } } }
          games {
            orderNum winnerId
            stage { name }
            selections { entrant { id } character { name } }
          }
        }
      }
    }
  }
`;
