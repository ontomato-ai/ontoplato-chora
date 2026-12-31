import {ChoraMapView} from '../../src/multi/integration.mjs';
import * as official from '../../src/official-widgets.mjs';
import {mountPreview} from './preview.mjs';
import {ChoraStyleControl} from '../../src/display-style.mjs';
import * as mapMembers from '../../src/official-map-members.mjs';
mountPreview({ChoraMap:ChoraMapView,...official,...mapMembers,ChoraStyleControl});
