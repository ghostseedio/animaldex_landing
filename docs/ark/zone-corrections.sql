-- The Ark's habitat types, corrected for 208 kinds (docs/ark/zone-corrections.md, the list with reasons: zone-corrections.tsv).
--
-- RUN IT LAST: only once the live engine reads atlas-v3 2d9a919b05ca. Until then a newcomer in its corrected zone would have
-- no home on the map, so it could not hunt or be found (147 of these kinds are hunters).
--
-- Animals already aboard keep the zone they have, and the home that goes with it.

BEGIN;

CREATE TEMP TABLE zone_fixes (
    species_profile_id uuid PRIMARY KEY,
    model_slug text NOT NULL,
    wrong_zone text NOT NULL,
    right_zone text NOT NULL
) ON COMMIT DROP;

INSERT INTO zone_fixes VALUES
  ('dd8ec645-5a9a-4550-9298-7bf6adbdc047', 'spotted-wood-owl', 'rainforest', 'woodland'),
  ('ac648872-d342-4fec-9c37-3fe6cf9288ef', 'sooty-headed-bulbul', 'rainforest', 'farm_garden'),
  ('0bf9ae47-74fb-4198-99ca-18ed92677be0', 'muscovy-duck', 'river_lake', 'farm_garden'),
  ('dffe27ce-ff64-4a50-a723-08309586fb56', 'jackdaw', 'mountains', 'farm_garden'),
  ('49e1286c-544f-4616-a35c-67a6c5ad4c92', 'great-kiskadee', 'rainforest', 'farm_garden'),
  ('2b4d305d-ab63-479a-aab5-adb2f08adbd4', 'lesser-grison', 'desert', 'grassland'),
  ('1d66fe44-7cfa-458e-a451-0e1c9e4a836c', 'turquoise-browed-motmot', 'rainforest', 'woodland'),
  ('3b0e98ca-01d5-4d73-98ee-ff8b4628e607', 'degu', 'farm_garden', 'grassland'),
  ('5e0e864f-68a9-4be8-ac96-cc2dd17c0d6e', 'green-spotted-puffer', 'coral_reef', 'seashore'),
  ('feed9cc8-e852-4655-8c74-6611e5c341a1', 'toco-toucan', 'rainforest', 'woodland'),
  ('8dd627fc-eddb-40ae-8530-cd487d766aea', 'greater-grison', 'desert', 'rainforest'),
  ('02650624-6d01-4ff1-92d2-3758d29bc64e', 'argus-monitor', 'desert', 'grassland'),
  ('fd4dd10a-e6c5-4bd1-ae65-52b0c37d82e7', 'helmeted-guineafowl', 'farm_garden', 'grassland'),
  ('28568cd9-5808-4ff7-99ec-ad08b5ef517a', 'sacred-kingfisher', 'river_lake', 'woodland'),
  ('9fbfb9ff-2eb2-43d1-af5e-bd61356876b7', 'bull-shark', 'open_ocean', 'seashore'),
  ('72a4b975-e7eb-46e0-b2e7-d8e2ebf5f141', 'roosterfish', 'open_ocean', 'seashore'),
  ('05c17a24-6059-4dc0-af03-d2afc9ecbf59', 'giant-pacific-octopus', 'open_ocean', 'seashore'),
  ('1df1fca2-1ba4-44e0-99cc-2df6181b5eaf', 'atlantic-tarpon', 'open_ocean', 'seashore'),
  ('c6c36831-c558-4b82-b2e2-1bc23d5dcad2', 'lesser-hedgehog-tenrec', 'rainforest', 'woodland'),
  ('6d2a12f6-e8c7-43be-9493-e69db8597869', 'mole-viper', 'rainforest', 'grassland'),
  ('43572880-a436-48fe-8cdc-a9bd99322cb6', 'collared-falconet', 'rainforest', 'woodland'),
  ('b41fa5b6-bd4a-4e68-91af-41e7177fa557', 'red-kneed-tarantula', 'rainforest', 'woodland'),
  ('efc883ce-5882-4748-89fa-08d389194965', 'greater-bulldog-bat', 'rainforest', 'river_lake'),
  ('d2c7d6f9-e1a0-4b6c-8773-cf03b2836812', 'regent-bowerbird', 'woodland', 'rainforest'),
  ('92f3b2ca-08f2-43fa-ab82-4b5073951894', 'giant-eland', 'grassland', 'woodland'),
  ('f420c4d3-563e-4806-b7a2-ba074b5674fa', 'devils-flower-mantis', 'rainforest', 'grassland'),
  ('d39d8f87-d00d-4ac2-8b1f-e7aad8c1383a', 'pinecone-fish', 'open_ocean', 'coral_reef'),
  ('2702e233-af77-4e72-96b5-d9326855956b', 'cayenne-caecilian', 'rainforest', 'river_lake'),
  ('57507079-7d7b-4eaa-b451-424a52b3d95b', 'madagascar-hognose-snake', 'desert', 'woodland'),
  ('90d392b3-0743-483c-a38c-512cf92a5401', 'lesser-kudu', 'grassland', 'woodland'),
  ('872bf2ba-8b58-4fed-b8e9-0ee32cb406ad', 'ring-tailed-lemur', 'rainforest', 'woodland'),
  ('3b29b766-8318-4f09-90b7-78cb3fb2e3b5', 'crocodile-monitor', 'wetland', 'rainforest'),
  ('34c1ff7e-cec0-4c4c-b110-9798fbf1fdc5', 'leafy-seadragon', 'coral_reef', 'seashore'),
  ('298d81b3-1a0e-48a4-b55d-6df6f465983d', 'common-toad', 'river_lake', 'woodland'),
  ('7a405044-ada9-458f-8ff3-c23eea5d1673', 'hyacinth-macaw', 'rainforest', 'grassland'),
  ('9641265c-78a2-4244-84ed-9115b928ecb6', 'four-horned-antelope', 'grassland', 'woodland'),
  ('8d5fd4a2-5570-4701-bbe0-19ffb4e4b4f5', 'coquerels-sifaka', 'rainforest', 'woodland'),
  ('a3e065c0-88bd-415c-87e6-6f0564cf9c37', 'elongated-tortoise', 'grassland', 'woodland'),
  ('8e49a1b4-645e-4d4b-9765-b0f2118a201a', 'bush-dog', 'grassland', 'rainforest'),
  ('28203c18-f117-41c6-99b7-a1709c7ac791', 'mexican-beaded-lizard', 'desert', 'woodland'),
  ('9145111c-a91b-4f6c-a57e-bfab7ef9b051', 'hamiltons-frog', 'river_lake', 'woodland'),
  ('7577474c-e10f-4081-bfa8-9d9485624709', 'labyrinth-funnel-weaver', 'woodland', 'grassland'),
  ('3b0c4056-be4d-4ab9-a83e-72e6e4af24ee', 'monte-iberia-eleuth', 'mountains', 'rainforest'),
  ('0d642316-c535-4ae1-976e-860dca33c3ab', 'geometric-tortoise', 'desert', 'grassland'),
  ('cf5944db-a2a8-486a-9637-ec8484bd4756', 'smalltooth-sawfish', 'open_ocean', 'seashore'),
  ('b3da7a72-5ca5-446d-8b58-076ff78d595b', 'bali-myna', 'farm_garden', 'woodland'),
  ('5b71215c-1ea7-4a62-9725-84edb7743f29', 'giant-ibis', 'rainforest', 'wetland'),
  ('94e1e2a2-b276-4beb-8e9b-99b179093a82', 'largetooth-sawfish', 'open_ocean', 'seashore'),
  ('a20aacbb-d96e-449e-9639-a8c9e64f6cb1', 'ploughshare-tortoise', 'desert', 'woodland'),
  ('f047b72b-252e-41d5-8c4b-4786647cfee1', 'bowmouth-guitarfish', 'open_ocean', 'coral_reef'),
  ('a9e8d108-906b-4ab4-830b-15e0769b0480', 'barred-eagle-owl', 'woodland', 'rainforest'),
  ('2cb09cb5-1581-4a50-9f0f-60e4b8ea6910', 'ant-mimicking-spider', 'rainforest', 'grassland'),
  ('b1879049-aa49-40ae-b6a0-afef43d6acd4', 'assassin-spider', 'woodland', 'rainforest'),
  ('64c803f4-1c7e-47f9-9ce8-ba09f3701437', 'vampire-crab', 'seashore', 'rainforest'),
  ('8a8dbf29-91bf-471e-9147-c9883b114ef6', 'tufted-gray-langur', 'rainforest', 'woodland'),
  ('55484627-4973-4156-80af-dcede6eab200', 'white-peacock-butterfly', 'woodland', 'grassland'),
  ('13408301-20ac-4183-9cec-cb334f265d2d', 'oscar-fish', 'farm_garden', 'river_lake'),
  ('5a0f488e-cecd-4f61-b8bc-2dae55ffc308', 'asian-common-toad', 'river_lake', 'farm_garden'),
  ('4af1bb7a-667a-4e7e-88dd-995fae7cd710', 'indo-pacific-tarpon', 'open_ocean', 'seashore'),
  ('18ae6cd9-7b78-41ab-bf53-ec3a20fda15f', 'mound-building-termite', 'grassland', 'rainforest'),
  ('0c3cedaa-4dde-4425-9f64-ad219ee74aae', 'cockatiel', 'farm_garden', 'grassland'),
  ('5e45587f-01e8-4000-9370-988f9813159f', 'black-skirt-tetra', 'farm_garden', 'river_lake'),
  ('7badf8bb-cd36-4c79-966f-e66c395ccf08', 'darwin-s-bark-spider', 'woodland', 'rainforest'),
  ('ddb76140-1078-47a6-a3b4-48059b25ba94', 'star-nosed-mole', 'woodland', 'wetland'),
  ('9149beef-dfc9-4471-815e-5b85145aa7dc', 'bigclaw-snapping-shrimp', 'coral_reef', 'seashore'),
  ('620629a1-4253-47c0-a487-671e7ce2d235', 'spanish-shawl-nudibranch', 'coral_reef', 'seashore'),
  ('e4059de5-4f77-47c0-b1d4-5eec7baf6270', 'verreauxs-sifaka', 'rainforest', 'woodland'),
  ('76cbab9e-f733-4ca6-ab21-1f312d30c1aa', 'green-huntsman-spider', 'rainforest', 'woodland'),
  ('8527c4a9-2097-4601-9ca0-f39df363905f', 'happy-face-spider', 'woodland', 'rainforest'),
  ('8bf2465d-99a6-4f01-a827-09112dbbaa78', 'longhorned-orbweaver', 'woodland', 'rainforest'),
  ('b0278dbd-f6ed-414a-bf90-ac3431022f1b', 'red-bearded-bee-eater', 'grassland', 'rainforest'),
  ('eae67c12-e71e-4f52-b8ed-a8f9fe539aa1', 'rufous-elephant-shrew', 'rainforest', 'grassland'),
  ('aea8821a-8d07-4c8f-99e8-8b8ca62251e6', 'marbled-orbweaver', 'farm_garden', 'woodland'),
  ('5b1565fe-f879-4cdb-8519-ce21f374735d', 'european-plaice', 'open_ocean', 'seashore'),
  ('fcbf4e43-3bce-428d-a98b-b7d55fc26133', 'spottail-mantis-shrimp', 'coral_reef', 'seashore'),
  ('376544ce-b073-4be6-b3b6-b09528038186', 'peacock-tarantula', 'desert', 'woodland'),
  ('342435e7-41c5-4492-a87f-30807041f3df', 'orange-sea-pen', 'open_ocean', 'seashore'),
  ('e60e7a2c-ef77-4427-861f-91bf54762122', 'mediterranean-feather-star', 'coral_reef', 'seashore'),
  ('ab9a494a-b939-4211-96c9-02e6982d484d', 'egyptian-fruit-bat', 'desert', 'woodland'),
  ('7b061218-1f5f-47a9-ace7-70d1a81edcfc', 'fat-tailed-dwarf-lemur', 'rainforest', 'woodland'),
  ('976ab3ef-1f12-44ed-9156-9c21a798e7b3', 'garibaldi-fish', 'coral_reef', 'seashore'),
  ('ddd1950b-b777-4239-807b-2a947c82495d', 'killdeer', 'seashore', 'grassland'),
  ('5d3691a6-0516-4318-be81-d8fadfffea0f', 'little-dragonfish', 'open_ocean', 'seashore'),
  ('2823d388-5cfb-43a3-9bba-624e9bce66ee', 'flying-gurnard', 'open_ocean', 'seashore'),
  ('4ace9063-b828-4111-876d-02118a9b4bad', 'cownose-ray', 'open_ocean', 'seashore'),
  ('28dd4e30-1a06-401f-b776-6873b62c0e1c', 'splendid-garden-eel', 'seashore', 'coral_reef'),
  ('e4c933a0-f333-4a9d-8f77-1e9f62e95bc1', 'splendid-toadfish', 'seashore', 'coral_reef'),
  ('e7706aeb-10d1-4d1b-aaaf-a964f815cca2', 'jewel-beetle', 'rainforest', 'woodland'),
  ('24df4b17-d3dd-4c1e-ae60-d166eede9da4', 'yellow-legged-nomad-bee', 'desert', 'grassland'),
  ('de0d952c-f317-45df-b09c-5bc4ea7600d9', 'bootlace-worm', 'open_ocean', 'seashore'),
  ('8592107e-8a1e-4e99-bb1c-9081ae20b813', 'picasso-bug', 'desert', 'grassland'),
  ('2dd6f14e-42c2-4fbd-b9fc-e76ec6c6491f', 'spiny-flower-mantis', 'rainforest', 'grassland'),
  ('7e28e462-a51b-4426-8836-c15b96b4c393', 'six-spotted-tiger-beetle', 'grassland', 'woodland'),
  ('a4fe69c3-e601-401d-ad09-db145e2deee2', 'turtle-ant', 'rainforest', 'woodland'),
  ('f5e8bb6d-35e9-4238-bb77-f991de321f16', 'grey-crowned-babbler', 'grassland', 'woodland'),
  ('b171d392-a0a3-403f-a2d7-2a3462c7c314', 'ladybird-spider', 'woodland', 'grassland'),
  ('a5795b47-f766-4305-94a1-83e90b9b521d', 'mirror-spider', 'grassland', 'woodland'),
  ('b8f815f2-9e6a-44e5-a9b4-cd69b13ceecf', 'european-storm-petrel', 'seashore', 'open_ocean'),
  ('b2848169-d292-4276-a604-2a803a31623f', 'rivolis-hummingbird', 'rainforest', 'mountains'),
  ('8165ab3b-837f-4c59-b166-56d31937e28e', 'australian-box-jellyfish', 'open_ocean', 'seashore'),
  ('e8d9e50f-6add-41b4-9aef-b0b89bfd156b', 'goose-barnacle', 'seashore', 'open_ocean'),
  ('52295fc0-336a-4a42-a77b-a42b82fe784c', 'wilsons-storm-petrel', 'seashore', 'open_ocean'),
  ('02d01bdd-93b2-48d5-9fd7-b3cd5aeffda7', 'cozumel-raccoon', 'rainforest', 'wetland'),
  ('892718a2-07ba-4063-814c-71ae5d5eb046', 'socorro-dove', 'desert', 'woodland'),
  ('bcd0c5e2-8484-4d67-b94d-d935bb049dfb', 'egyptian-mongoose', 'desert', 'grassland'),
  ('e221326e-3f14-4990-834b-cfa35d105408', 'spiny-hill-turtle', 'river_lake', 'rainforest'),
  ('7af15e36-f7e9-4bcb-8631-39dc57f86199', 'turbot', 'open_ocean', 'seashore'),
  ('993075be-f422-47e7-8fcd-8ee48a5c2345', 'lesser-sandeel', 'open_ocean', 'seashore'),
  ('5627f807-40e4-473f-beb9-5008a66ad997', 'cuckoo-wrasse', 'coral_reef', 'seashore'),
  ('83638122-d172-4d47-975c-247fd7abbf7f', 'pied-fantail', 'rainforest', 'farm_garden'),
  ('b8e6121d-1626-4acb-9765-e7c2c0fb0112', 'egyptian-grasshopper', 'desert', 'woodland'),
  ('4d4db81b-6960-4d07-9f57-fcbf6394f120', 'ghost-mantis', 'rainforest', 'grassland'),
  ('8febb8f0-4a8f-4c5a-b4c0-6fc16ece8116', 'cape-golden-mole', 'desert', 'grassland'),
  ('62b2b031-5847-4f01-bb2e-dd8564931043', 'moss-mimic-stick-insect', 'woodland', 'rainforest'),
  ('bbcc52f8-6055-4ffd-a76f-24cc0ee325b0', 'bronze-ground-beetle', 'grassland', 'woodland'),
  ('747f2715-3f32-47bd-a535-8c13df854eb7', 'lichen-katydid', 'woodland', 'rainforest'),
  ('d16268ae-b798-4e19-aea8-9d058c579993', 'giant-katydid', 'rainforest', 'woodland'),
  ('ac8c6c7c-265f-4158-bdd7-02a505e81c83', 'texas-unicorn-mantis', 'desert', 'grassland'),
  ('2a0f1f95-828d-4e27-b773-ec67725e9888', 'black-sea-bass', 'open_ocean', 'seashore'),
  ('32f42c8e-4c18-4923-8bfc-8c6314f255ba', 'white-throated-needletail', 'rainforest', 'woodland'),
  ('c4271291-80ea-479d-8ae7-6e46cd9acf96', 'malagasy-giant-rat', 'rainforest', 'woodland'),
  ('0913bcec-6a99-4d89-98af-2fb4adc700c1', 'harp-sponge', 'coral_reef', 'open_ocean'),
  ('f9978eb1-ab6a-4ca8-9725-6a7cd3af205f', 'feathertail-glider', 'rainforest', 'woodland'),
  ('d0cef1b8-0d4b-46c0-87ac-ca2c7c79fa58', 'long-nosed-bandicoot', 'grassland', 'woodland'),
  ('eed03d4e-eb5a-44ca-9589-67bec5263eba', 'pink-see-through-fantasia', 'coral_reef', 'open_ocean'),
  ('f2a5d437-58e3-47f1-975b-cbbb9192834c', 'marginated-tortoise', 'desert', 'grassland'),
  ('459aeffd-0501-4e9b-bb4e-9fd43899f6e6', 'american-lobster', 'open_ocean', 'seashore'),
  ('f8271467-ab68-4bfe-88bd-3af46909fa0e', 'african-pygmy-kingfisher', 'river_lake', 'woodland'),
  ('98f68344-aa2a-43c6-a7df-4b35db2d9732', 'horned-sungem', 'mountains', 'grassland'),
  ('5d9b10de-4e83-4092-a039-342160b1e989', 'turtle-frog', 'river_lake', 'woodland'),
  ('ac6f20f2-cb04-4ecd-b914-93a50c3e64d9', 'rainbow-scarab', 'rainforest', 'grassland'),
  ('6cd1af6f-f788-4626-9d86-03ef191f8c8e', 'flower-hat-jelly', 'open_ocean', 'seashore'),
  ('8e14b77c-e6a2-4430-8873-96431d02edcc', 'pacific-parrotlet', 'rainforest', 'woodland'),
  ('be2b2968-f010-403e-b081-6a16c0661c43', 'giant-stick-katydid', 'rainforest', 'grassland'),
  ('cf212c64-50d1-4fa0-8ab8-ea20b226f2f5', 'strawberry-hermit-crab', 'coral_reef', 'seashore'),
  ('96e69c23-30ff-44cc-bf16-523f59f9ed74', 'palm-flatid-planthopper', 'rainforest', 'woodland'),
  ('3e9be24b-36c6-45aa-aaa1-3f82a1af3557', 'brazilian-lava-lizard', 'rainforest', 'grassland'),
  ('f2da4fd7-8c21-41d6-910f-294bd7242cc4', 'pink-spotted-hawkmoth', 'rainforest', 'farm_garden'),
  ('2642ce1a-6be1-4502-b26f-69fb7aa870c6', 'striped-albatross', 'open_ocean', 'grassland'),
  ('0a1daf5d-a03f-49e2-b2d7-33c5316b68d7', 'common-european-harvestman', 'woodland', 'grassland'),
  ('095fa090-478d-496a-aa8a-81402d4ddf19', 'triangulate-combfoot', 'woodland', 'farm_garden'),
  ('fbefc70b-8232-4322-9d59-dde17a4ef5d6', 'black-spiny-tailed-iguana', 'desert', 'woodland'),
  ('b65ecb44-4684-4282-ad03-385b8717be49', 'snubnose-pompano', 'open_ocean', 'seashore'),
  ('3c0c5046-1659-41aa-92fd-27108804de86', 'leopard-shark', 'open_ocean', 'seashore'),
  ('89242aa9-d09d-41d2-9726-4433b38951ea', 'carpenter-ant', 'woodland', 'rainforest'),
  ('44bbe45c-8a79-45c8-9df6-b16a0154e176', 'winter-white-dwarf-hamster', 'farm_garden', 'grassland'),
  ('55ef7584-cd74-4854-bac1-9b8148a07723', 'four-lined-whiptail-lizard', 'desert', 'grassland'),
  ('646dbab9-e023-46aa-b6dc-7db85c1615e2', 'streaked-gurnard', 'open_ocean', 'seashore'),
  ('58aac1d0-0c83-40f5-a745-2e8a27d5549b', 'common-stingray', 'open_ocean', 'seashore'),
  ('5c4defab-42a7-4fcf-9e19-0d98c12d649a', 'white-seabream', 'open_ocean', 'seashore'),
  ('b78add8c-891d-4ca9-9eed-12617ffa7a67', 'pot-bellied-seahorse', 'coral_reef', 'seashore'),
  ('6326e253-4515-4aff-ab1f-3964f0b4aa2a', 'chaco-golden-knee-tarantula', 'desert', 'grassland'),
  ('cb97cdbc-b000-4b94-a77f-d93a2e862bbe', 'common-wolf-snake', 'woodland', 'farm_garden'),
  ('e24a55c4-6f42-4bf3-9914-3eb74d149ddb', 'green-peafowl', 'farm_garden', 'woodland'),
  ('be3f5106-601a-469a-938a-655f88d9850b', 'black-planthopper', 'wetland', 'farm_garden'),
  ('692eb783-aa0f-4859-ac59-65219c98147e', 'giant-whip-scorpion', 'rainforest', 'desert'),
  ('77b5f126-f8a0-4db4-8573-2145b59a4d74', 'blossom-headed-parakeet', 'rainforest', 'woodland'),
  ('b32580bd-cbf0-428d-b42c-f3a9963e017e', 'common-wanderer', 'grassland', 'woodland'),
  ('69579021-1299-49fa-b1ce-2754a4f88c74', 'longspine-snipefish', 'coral_reef', 'open_ocean'),
  ('69a47720-c24c-416e-8b43-b90813f90e9f', 'blue-fronted-amazon', 'rainforest', 'woodland'),
  ('a09a9ecb-1dd9-4066-b8c7-96a50761dc14', 'rove-beetle', 'woodland', 'wetland'),
  ('164dc206-338e-409c-ae4c-73709edbbd9a', 'harnessed-moth', 'rainforest', 'grassland'),
  ('9bc7d088-d61e-42e6-bf89-58d8fc8472cd', 'stalk-eyed-fly', 'rainforest', 'wetland'),
  ('3c379e02-1d6e-48c9-b2a6-d9acc132584c', 'fan-horned-beetle', 'rainforest', 'woodland'),
  ('98a7bde2-d8ff-4de9-acf3-252f5272c49a', 'brown-throated-sunbird', 'rainforest', 'farm_garden'),
  ('00a53fdc-1c2d-4144-b93d-f57a00485670', 'stick-mantis', 'woodland', 'rainforest'),
  ('4608d7f5-7ccd-486d-80b5-cd49865e38e0', 'red-crowned-parrot', 'rainforest', 'woodland'),
  ('d75c35e7-7935-488b-b9e5-18e3d36b98d6', 'oriental-white-eye', 'rainforest', 'woodland'),
  ('b6366177-4777-4014-b24b-388e3303fb77', 'malayan-box-turtle', 'rainforest', 'wetland'),
  ('eaa827aa-e7f3-43f1-83d7-e9d8cd99bf16', 'white-throated-kingfisher', 'river_lake', 'farm_garden'),
  ('c8ca22b9-6e38-4082-8a84-68915cfb6ec0', 'white-crested-laughingthrush', 'mountains', 'woodland'),
  ('cbf5e5c0-4d55-41bc-9278-58a9a5132652', 'military-macaw', 'rainforest', 'mountains'),
  ('6a18ca85-4cdd-42a9-a6f4-7d820ec0be08', 'mitred-parakeet', 'rainforest', 'mountains'),
  ('d1aa76b6-2ba2-453c-9b48-d8e637867a4b', 'pointed-snail', 'woodland', 'grassland'),
  ('ca0944d9-0492-42bf-a66a-091cd6b4c82c', 'campbells-dwarf-hamster', 'farm_garden', 'grassland'),
  ('e121ad7b-ca84-460e-b6f1-055041e85192', 'brilliant-blue', 'rainforest', 'grassland'),
  ('1948c375-8667-4714-b1eb-051f85f0930b', 'map-butterfly', 'rainforest', 'woodland'),
  ('02cac3e0-47d8-4b8c-8494-d62492340c90', 'red-palm-weevil', 'rainforest', 'farm_garden'),
  ('7d290cdd-ec8d-42de-a55a-9dc71521fc10', 'olive-backed-sunbird', 'rainforest', 'farm_garden'),
  ('872c7976-d89c-4050-aeb8-cc39bcba147f', 'pale-billed-flowerpecker', 'rainforest', 'farm_garden'),
  ('74b279a8-eddb-4e7f-baa6-69783b9e808c', 'white-browed-fantail', 'rainforest', 'woodland'),
  ('5d7c0a66-9329-4acb-90f3-fac374f05145', 'peterss-jumping-spider', 'woodland', 'farm_garden'),
  ('b2cbfb3a-8e7b-49a5-8027-e9afcfe8aa88', 'big-headed-ant', 'rainforest', 'farm_garden'),
  ('647609e3-c85e-4c23-9483-02a873a3cace', 'oertzens-lizard', 'desert', 'mountains'),
  ('2cc8587a-8d10-418f-8bdf-560f1ea6a2d5', 'veiled-chameleon', 'rainforest', 'mountains'),
  ('2c35810b-b507-4011-b05d-b6c189a46616', 'coffee-hawk-moth', 'rainforest', 'farm_garden'),
  ('cd0a0e4b-86c7-470a-969e-103f6b7c0877', 'dingy-bushbrown', 'rainforest', 'woodland'),
  ('8945918f-8e97-44d7-a268-ff811ac89c77', 'bengal-monitor', 'wetland', 'woodland'),
  ('9c8ab842-5432-4e7f-a78d-62a63eae454f', 'tarpon', 'open_ocean', 'seashore'),
  ('ccf0132c-4320-4493-82bd-b3cbe370e696', 'peach-faced-lovebird', 'farm_garden', 'desert'),
  ('3c5e665b-d4fc-4c98-9063-c0052015071b', 'common-sandpiper', 'seashore', 'river_lake'),
  ('24c929d9-4f5c-4725-8117-9fc2f347cc77', 'carpet-chameleon', 'rainforest', 'grassland'),
  ('f4436c21-9c37-418e-abfc-41db7440a6a1', 'common-land-iguana', 'seashore', 'desert'),
  ('c8659b1d-7002-435e-b965-cd239226da71', 'dione-ratsnake', 'rainforest', 'grassland'),
  ('b0ce3ab2-4890-4871-8ad7-9d118d00f7c1', 'giant-chameleon', 'rainforest', 'woodland'),
  ('52bbd82f-9c2d-400c-8357-e079a867f21a', 'helmeted-chameleon', 'rainforest', 'mountains'),
  ('3cb5bd2b-e339-4882-bc1f-7a34ffc5a021', 'hump-snout-lizard', 'desert', 'rainforest'),
  ('66a9f7cf-b3e6-4698-8591-7f344dafbda6', 'masked-lovebird', 'farm_garden', 'grassland'),
  ('f02f0373-6b1f-4ca4-a315-499ab6223df7', 'ruby-pyrausta-moth', 'woodland', 'grassland'),
  ('8349ce06-432b-4fed-96aa-4e9e6afb1d28', 'california-legless-lizard', 'desert', 'woodland'),
  ('4616e774-d1a4-486c-abfa-f382feec4765', 'algerian-millipede', 'desert', 'woodland'),
  ('255c8fdc-44cf-42f5-a9df-135343389ffe', 'dusky-sleeper', 'coral_reef', 'river_lake'),
  ('e6d1605b-fff5-4b9e-a2b6-81e912197828', 'european-crane-fly', 'wetland', 'grassland'),
  ('9ca23245-3bbd-4f6b-83f4-69cb75ce4551', 'fox-moth', 'woodland', 'grassland'),
  ('1aae18ed-39f4-4109-a3b4-c5528c7024e6', 'little-black-cormorant', 'seashore', 'river_lake'),
  ('90b9ac2c-57eb-4617-98ed-12c7975852b0', 'pennsylvania-ground-beetle', 'woodland', 'farm_garden'),
  ('997a9232-177a-4fbc-be36-0922b3f41107', 'stone-centipede', 'desert', 'woodland'),
  ('42ced3d3-0aaa-4294-8fd5-0fc8f47474e0', 'patagonian-blenny', 'open_ocean', 'seashore');

CREATE TABLE IF NOT EXISTS public.voyage_zone_fix_backup_20261224 (
    species_profile_id uuid PRIMARY KEY, zone text NOT NULL, realm text[], backed_up_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.voyage_zone_fix_backup_20261224 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.voyage_zone_fix_backup_20261224 FROM anon, authenticated;
INSERT INTO public.voyage_zone_fix_backup_20261224 (species_profile_id, zone, realm)
SELECT vs.species_profile_id, vs.zone, t.realm
  FROM zone_fixes f
  JOIN public.voyage_species vs ON vs.species_profile_id = f.species_profile_id
  LEFT JOIN public.voyage_species_traits t ON t.species_profile_id = f.species_profile_id
 WHERE vs.zone = f.wrong_zone
ON CONFLICT (species_profile_id) DO NOTHING;

-- Only where the zone is still the one that was reviewed.
UPDATE public.voyage_species vs
   SET zone = f.right_zone
  FROM zone_fixes f
 WHERE vs.species_profile_id = f.species_profile_id
   AND vs.zone = f.wrong_zone;

-- #800 Common Toad: stored as living in water only; it lives on land and visits ponds to breed.
UPDATE public.voyage_species_traits t
   SET realm = ARRAY['fresh', 'land']
  FROM zone_fixes f
 WHERE t.species_profile_id = f.species_profile_id
   AND f.model_slug = 'common-toad'
   AND t.realm = ARRAY['fresh'];

DO $$
DECLARE
    v_left integer;
BEGIN
    SELECT count(*) INTO v_left
      FROM zone_fixes f
      JOIN public.voyage_species vs ON vs.species_profile_id = f.species_profile_id
     WHERE vs.zone <> f.right_zone;
    IF v_left > 0 THEN
        RAISE EXCEPTION '% kinds have another zone than the one reviewed; look at them first', v_left;
    END IF;
END $$;

COMMIT;
