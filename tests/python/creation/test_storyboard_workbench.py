from uuid import uuid4

import pytest
from drama_fixtures import (
    make_shot,
    one_scene,
)

pytestmark = pytest.mark.cpu


@pytest.mark.parametrize(('first', 'second'), [
    (None, 'shot_001_01'),
    ('k' * 96 + '_alpha', 'k' * 96 + '_beta'),
])
def test_shot_key_collisions_after_defaulting_or_truncation(first, second):
    source = uuid4()
    with pytest.raises(ValueError, match='shotKey'):
        one_scene('Collision', 'A', overview='Test', shots=(
            make_shot('01', 2000, 'A', source, 'L1', shotKey=first),
            make_shot('02', 2000, 'B', source, 'L2', shotKey=second),
        ))
